/**
 * „Ново“ comes off by itself. Once a week the products added more than two weeks ago stop being new, the oldest
 * first, and only while at least LEAST of them stay on the page „Нови продукти“.
 * Called by the daily cron and by every deploy; the week it last ran in is kept in `settings`.
 */
import { and, eq, inArray } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "./schema";
import { categories, products, settings } from "./schema";

const KEY = "new-products-week";
export const NEW_DAYS = 14;
export const LEAST_NEW = 40;

/** The Monday of the week in Bulgaria, "2026-12-21". */
export function weekOf(now: Date) {
  const day = new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia" }).format(now)}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

/** How many products stopped being new; 0 when it had run this week already. */
export async function retireNewProducts(db: LibSQLDatabase<typeof schema>, now = new Date()) {
  const week = weekOf(now);
  const [last] = await db.select().from(settings).where(eq(settings.key, KEY)).limit(1);
  if (last && (JSON.parse(last.value) as { week: string }).week >= week) return 0;

  const [fresh, cats] = await Promise.all([
    db
      .select({ id: products.id, categoryId: products.categoryId, createdAt: products.createdAt })
      .from(products)
      .where(and(eq(products.isNew, true), eq(products.active, true))),
    db.select({ id: categories.id, parentId: categories.parentId, active: categories.active }).from(categories),
  ]);
  // The page shows only what is on sale, so only that counts (`sellable` in lib/queries.ts).
  const catOf = new Map(cats.map((c) => [c.id, c]));
  const onSale = (id: number) => {
    const c = catOf.get(id);
    return Boolean(c?.active && (c.parentId === null || (catOf.get(c.parentId)?.active ?? true)));
  };
  const shown = fresh.filter((p) => onSale(p.categoryId)).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id - b.id);
  const until = now.getTime() - NEW_DAYS * 86_400_000;
  const removed = shown
    .filter((p) => p.createdAt.getTime() <= until)
    .slice(0, Math.max(0, shown.length - LEAST_NEW))
    .map((p) => p.id);

  const value = JSON.stringify({ week, removed });
  const note = db.insert(settings).values({ key: KEY, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
  if (removed.length > 0) await db.batch([note, db.update(products).set({ isNew: false }).where(inArray(products.id, removed))]);
  else await note;
  return removed.length;
}
