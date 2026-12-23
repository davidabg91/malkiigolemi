import "server-only";
import { and, eq, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { type OrderItem, orderItems, orders } from "@/db/schema";

/**
 * Which goods of the orders gathered in the Facebook group are in the shop. The site does not follow what is ordered
 * from the supplier: the admins do that themselves. A line counts as in the shop (`arrivedAt`) once the admin wrote to
 * the people of its post, pressed „Пристигна“ on the order page, or marked the order ready. An order
 * becomes "Готова за взимане" by itself once everything in it is in the shop; one with only part of it there waits
 * for the rest, and the admin may split the arrived part off (lib/fb-orders.ts, `splitArrivedPart`).
 */

type Tx = Parameters<Parameters<(typeof db)["transaction"]>[0]>[0];

/** The same goods: one product of the site, or (without one) one group post, or (older lines) one name; and one colour or variant. */
export type Goods = { productId: number | null; fbPostId: number | null; name: string; color: string | null };

export const goodsOfLine = (l: Pick<OrderItem, "productId" | "fbPostId" | "name" | "color">): Goods => ({
  productId: l.productId,
  fbPostId: l.productId == null ? l.fbPostId : null,
  name: l.name,
  color: l.color,
});

/** A short text for goods, used in addresses and forms: "p12~Голяма", "f34~", "nСвещ~". */
export const goodsKey = (g: Goods) => `${g.productId != null ? `p${g.productId}` : g.fbPostId != null ? `f${g.fbPostId}` : `n${g.name}`}~${g.color ?? ""}`;

export function parseGoodsKey(key: string): Goods | null {
  const cut = key.lastIndexOf("~");
  if (cut < 2) return null;
  const kind = key[0];
  const id = key.slice(1, cut);
  const color = key.slice(cut + 1) || null;
  if (kind === "p" && /^\d+$/.test(id)) return { productId: Number(id), fbPostId: null, name: "", color };
  if (kind === "f" && /^\d+$/.test(id)) return { productId: null, fbPostId: Number(id), name: "", color };
  if (kind === "n" && id) return { productId: null, fbPostId: null, name: id, color };
  return null;
}

/** Order lines of these goods. */
export const lineIsGoods = (g: Goods): SQL =>
  and(
    g.productId != null
      ? eq(orderItems.productId, g.productId)
      : g.fbPostId != null
        ? and(isNull(orderItems.productId), eq(orderItems.fbPostId, g.fbPostId))
        : and(isNull(orderItems.productId), isNull(orderItems.fbPostId), eq(orderItems.name, g.name)),
    g.color ? eq(orderItems.color, g.color) : isNull(orderItems.color),
  )!;

/**
 * Orders gathered in the group that still wait for their goods or their customer: not sent, not cancelled, not
 * taken; a pickup order in "Чака в магазина" (since it is marked so, with `readyAt`) too.
 */
export const openFbOrder: SQL = and(
  eq(orders.source, "facebook"),
  isNull(orders.trackingNumber),
  or(inArray(orders.status, ["new", "confirmed"]), and(eq(orders.status, "shipped"), eq(orders.delivery, "store"), isNotNull(orders.readyAt))),
)!;

export type Supply = "waiting" | "arrived";
export const supplyOf = (l: Pick<OrderItem, "arrivedAt">): Supply => (l.arrivedAt ? "arrived" : "waiting");

/** Pieces of an order's lines in each state. */
export function supplyCount(lines: Pick<OrderItem, "arrivedAt" | "qty">[]) {
  const n = { waiting: 0, arrived: 0, total: 0 };
  for (const l of lines) {
    n[supplyOf(l)] += l.qty;
    n.total += l.qty;
  }
  return n;
}

export type LineBase = Pick<OrderItem, "productId" | "name" | "sku" | "price" | "color" | "deliveryTime" | "fbPostId">;

/**
 * Adds pieces to an order: onto its line of the same goods and price that is not in the shop yet, or a new line.
 * Never onto a line ordered on the site: that one keeps what it took from the site's count, which these do not touch.
 */
export async function putPieces(tx: Tx, orderId: number, base: LineBase, qty: number) {
  if (qty <= 0) return;
  const [line] = await tx
    .select()
    .from(orderItems)
    .where(
      and(
        eq(orderItems.orderId, orderId),
        base.productId != null
          ? and(eq(orderItems.productId, base.productId), eq(orderItems.price, base.price))
          : and(isNull(orderItems.productId), base.fbPostId != null ? eq(orderItems.fbPostId, base.fbPostId) : and(isNull(orderItems.fbPostId), eq(orderItems.name, base.name))),
        base.color ? eq(orderItems.color, base.color) : isNull(orderItems.color),
        isNull(orderItems.arrivedAt),
        isNull(orderItems.stockTaken),
      ),
    )
    .limit(1);
  if (line) {
    await tx
      .update(orderItems)
      // More pieces than the customer was written about: the line counts as not written about again.
      .set({ qty: line.qty + qty, notifiedAt: null })
      .where(eq(orderItems.id, line.id));
  } else {
    await tx.insert(orderItems).values({ orderId, ...base, qty });
  }
}

/** Orders among these whose every line is now in the shop and that are not marked ready yet. */
async function completeOrders(tx: Tx, ids: Iterable<number>) {
  const list = [...new Set(ids)];
  if (list.length === 0) return [];
  const lines = await tx
    .select({ orderId: orderItems.orderId, arrivedAt: orderItems.arrivedAt, readyAt: orders.readyAt })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(inArray(orderItems.orderId, list), openFbOrder));
  const byOrder = new Map<number, boolean>();
  for (const l of lines) byOrder.set(l.orderId, (byOrder.get(l.orderId) ?? true) && Boolean(l.arrivedAt) && !l.readyAt);
  return [...byOrder].filter(([, all]) => all).map(([id]) => id);
}

/**
 * The order page's „Пристигна“ on one line: its pieces are in the shop now (they came, or were on the shelf after
 * all). `complete` holds the order when that was the last thing it waited for. Lines are not merged here, so the
 * mark can be taken back exactly (lineBack).
 */
export async function lineArrived(lineId: number): Promise<{ at: Date; orderId: number; left: number; complete: number[] } | null> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ line: orderItems })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(and(eq(orderItems.id, lineId), openFbOrder, isNull(orders.readyAt)))
      .limit(1);
    if (!row || row.line.arrivedAt) return null;
    // Whole seconds: that is what the column keeps, and lineBack compares with it.
    const at = new Date(Math.floor(Date.now() / 1000) * 1000);
    await tx.update(orderItems).set({ arrivedAt: at }).where(eq(orderItems.id, lineId));
    const [left] = await tx
      .select({ n: sql<number>`coalesce(sum(${orderItems.qty}), 0)` })
      .from(orderItems)
      .where(and(eq(orderItems.orderId, row.line.orderId), isNull(orderItems.arrivedAt)));
    return { at, orderId: row.line.orderId, left: Number(left?.n ?? 0), complete: await completeOrders(tx, [row.line.orderId]) };
  });
}

/**
 * Takes back a „Пристигна“ pressed by mistake: only the mark made at `at` (so never pieces taken from the shelf or
 * arrived another way), and only while the order is not marked ready. The line waits again.
 */
export async function lineBack(lineId: number, at: number) {
  const [row] = await db
    .select({ arrivedAt: orderItems.arrivedAt })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(eq(orderItems.id, lineId), openFbOrder, isNull(orders.readyAt)))
    .limit(1);
  if (!row?.arrivedAt || row.arrivedAt.getTime() !== at) return false;
  await db.update(orderItems).set({ arrivedAt: null }).where(eq(orderItems.id, lineId));
  return true;
}
