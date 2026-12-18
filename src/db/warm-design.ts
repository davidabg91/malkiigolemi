/**
 * Goes with the warm design (December 2026): the categories that still have the pictures they had before
 * it get the new ones drawn for them. Runs once; what the admin chooses afterwards is never touched again.
 */
import { and, eq, isNull, or } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "./schema";
import { categories, settings } from "./schema";

const KEY = "warm-design-applied";

/** True when it did its work now, false when it had been done before. */
export async function applyWarmDesign(db: LibSQLDatabase<typeof schema>) {
  const [done] = await db.select().from(settings).where(eq(settings.key, KEY)).limit(1);
  if (done) return false;
  const root = isNull(categories.parentId);
  const perfumes = and(root, eq(categories.name, "Парфюми"));
  await db.batch([
    db.update(categories).set({ icon: "Cosmetics" }).where(and(root, eq(categories.tile, "kozmetika"), eq(categories.icon, "Flower2"))),
    db.update(categories).set({ icon: "Perfume" }).where(and(perfumes, eq(categories.icon, "ShoppingBasket"))),
    db.update(categories).set({ tile: "parfyumi" }).where(and(perfumes, or(isNull(categories.tile), eq(categories.tile, "auto")))),
    db.insert(settings).values({ key: KEY, value: "1" }),
  ]);
  return true;
}
