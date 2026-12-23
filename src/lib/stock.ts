import "server-only";
import { and, eq, gt, isNotNull, sql } from "drizzle-orm";
import { revalidateTag } from "next/cache";
import { db } from "@/db";
import { orderEvents, orderItems, products, type OrderItem } from "@/db/schema";
import { leftOf, MAX_ON_HAND } from "./on-hand";
import { matchColor } from "./product-colors";
import { CATALOG_TAG } from "./queries";

type Tx = Parameters<Parameters<(typeof db)["transaction"]>[0]>[0];
type Goods = Pick<OrderItem, "productId" | "color">;

/**
 * The site's count of its goods as orders move it (what the count means is in lib/on-hand.ts). Every line of an order
 * remembers how many pieces it took (`orderItems.stockTaken`), so exactly those go back, once, whatever happened to
 * the order meanwhile. Lines from the Facebook group remember nothing (null) and are passed over everywhere here.
 */

/** Thrown inside the order's transaction when there is less than ordered; nothing of the order is then saved. */
export class NotEnough extends Error {}

/** The count a line stands on, or null when there is none: not counted, no such colour any more, or no such product. */
async function countOf(tx: Tx, goods: Goods) {
  if (goods.productId == null) return null;
  const [p] = await tx
    .select({ id: products.id, onHand: products.onHand, colorOnHand: products.colorOnHand, colorOptions: products.colorOptions })
    .from(products)
    .where(eq(products.id, goods.productId))
    .limit(1);
  if (!p) return null;
  const color = matchColor(p.colorOptions, goods.color);
  // An order from before the product got its colours, or for one it no longer has.
  if (p.colorOptions.length > 0 && !color) return null;
  const left = leftOf(p, color);
  return left === null ? null : { ...p, color, left };
}

/**
 * Changes a count by `by` pieces, never below nothing, and says by how many it did.
 * Two orders cannot get here at once: a transaction holds the database for writing from its start. The count as it
 * was read stands in the condition too, so it could not be overwritten even if they did.
 */
async function move(tx: Tx, count: NonNullable<Awaited<ReturnType<typeof countOf>>>, by: number): Promise<number> {
  const now = Math.min(MAX_ON_HAND, Math.max(0, count.left + by));
  if (now === count.left) return 0;
  const [set, asRead] = count.color
    ? [
        { colorOnHand: count.colorOptions.map((c, i) => (c === count.color ? now : (count.colorOnHand[i] ?? null))) },
        sql`json(${products.colorOnHand}) = json(${JSON.stringify(count.colorOnHand)})`,
      ]
    : [{ onHand: now }, eq(products.onHand, count.left)];
  const changed = await tx
    .update(products)
    .set(set)
    .where(and(eq(products.id, count.id), asRead))
    .returning({ id: products.id });
  if (changed.length === 0) throw new Error("The count changed while it was being changed");
  return Math.abs(now - count.left);
}

/** Takes the pieces of a line that is being ordered. Returns what the line remembers; throws NotEnough. */
export async function takeStock(tx: Tx, line: Goods & { qty: number }): Promise<number> {
  const count = await countOf(tx, line);
  if (!count) return 0;
  if (count.left < line.qty) throw new NotEnough();
  return move(tx, count, -line.qty);
}

/** Gives back pieces a line had taken; returns how many the count went up by. */
export async function giveBack(tx: Tx, line: Goods, pieces: number): Promise<number> {
  const count = pieces > 0 ? await countOf(tx, line) : null;
  return count ? move(tx, count, pieces) : 0;
}

/** The order is cancelled: its goods can be ordered again. Returns whether the count of anything changed. */
export async function releaseOrder(tx: Tx, orderId: number): Promise<boolean> {
  const lines = await tx
    .select()
    .from(orderItems)
    .where(and(eq(orderItems.orderId, orderId), gt(orderItems.stockTaken, 0)));
  for (const line of lines) {
    await tx.update(orderItems).set({ stockTaken: 0 }).where(eq(orderItems.id, line.id));
    await giveBack(tx, line, line.stockTaken!);
  }
  return lines.length > 0;
}

/**
 * A cancelled order goes on after all: its goods are taken again. The admin decided so and is not stopped when some
 * were sold meanwhile; what there is gets taken, and the order's page says that not everything was there.
 */
export async function retakeOrder(tx: Tx, orderId: number): Promise<boolean> {
  const lines = await tx
    .select()
    .from(orderItems)
    .where(and(eq(orderItems.orderId, orderId), isNotNull(orderItems.stockTaken)));
  let moved = false;
  let short = false;
  for (const line of lines) {
    const wanted = line.qty - line.stockTaken!;
    const count = wanted > 0 ? await countOf(tx, line) : null;
    if (!count) continue;
    const taken = await move(tx, count, -wanted);
    if (taken < wanted) short = true;
    if (taken === 0) continue;
    moved = true;
    await tx
      .update(orderItems)
      .set({ stockTaken: line.stockTaken! + taken })
      .where(eq(orderItems.id, line.id));
  }
  await tx.delete(orderEvents).where(and(eq(orderEvents.orderId, orderId), eq(orderEvents.type, "stock_short")));
  if (short) await tx.insert(orderEvents).values({ orderId, type: "stock_short" });
  return moved;
}

/**
 * Lines of an order that hold less than their pieces although the product is counted, after the order was opened
 * again (see retakeOrder). Empty for every other order.
 */
export async function shortLines(orderId: number): Promise<{ name: string; color: string | null; missing: number }[]> {
  const rows = await db
    .select({ name: orderItems.name, qty: orderItems.qty, taken: orderItems.stockTaken, color: orderItems.color, onHand: products.onHand, colorOnHand: products.colorOnHand, colorOptions: products.colorOptions })
    .from(orderItems)
    .innerJoin(products, eq(products.id, orderItems.productId))
    .where(
      and(
        eq(orderItems.orderId, orderId),
        isNotNull(orderItems.stockTaken),
        sql`exists (select 1 from ${orderEvents} where ${orderEvents.orderId} = ${orderItems.orderId} and ${orderEvents.type} = 'stock_short')`,
      ),
    );
  return rows.flatMap((r) => (r.taken! < r.qty && leftOf(r, r.color) !== null ? [{ name: r.name, color: r.color, missing: r.qty - r.taken! }] : []));
}

/**
 * The count moved: every page shows it from now on. Works wherever an order can change (a form, Stripe's webhook, the
 * daily job). Never throws: the order itself is saved, and the count is checked again when the next one is placed.
 */
export function stockMoved() {
  try {
    revalidateTag(CATALOG_TAG, { expire: 0 });
  } catch (e) {
    console.error("Catalogue not refreshed after the count moved", e);
  }
}

/** Another order is being saved this very moment; waiting a little and trying again is enough. */
const isBusy = (e: unknown): boolean =>
  e instanceof Error && (/SQLITE_BUSY|database is locked/i.test(`${(e as { code?: string }).code ?? ""} ${e.message}`) || (e.cause != null && isBusy(e.cause)));

/** Runs `work` again when the database is taken by another order. Only for a whole transaction: a failed one leaves nothing behind. */
export async function whenFree<T>(work: () => Promise<T>, tries = 6): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await work();
    } catch (e) {
      if (i >= tries || !isBusy(e)) throw e;
      await new Promise((done) => setTimeout(done, 60 * i + Math.random() * 120));
    }
  }
}
