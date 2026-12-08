import "server-only";
import { and, asc, eq, inArray, isNotNull, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { type OrderItem, orderItems, orders, products, supplierOrders } from "@/db/schema";
import { moveStock } from "./stock";

/**
 * Where the goods of the orders gathered in the Facebook group are. Each order line is in one of three states:
 * waiting to be ordered from the supplier, ordered ("Поръчах", `supplierOrderId`) and on its way, or in the shop
 * (`arrivedAt`: taken from the shelf when the comment came in, or arrived with its supplier order). An order
 * becomes "Готова за взимане" by itself once everything in it is in the shop; one with only part of it there waits
 * for the rest, and the admin may split the arrived part off (lib/fb-orders.ts, `splitArrivedPart`).
 */

type Tx = Parameters<Parameters<(typeof db)["transaction"]>[0]>[0];
type Db = typeof db | Tx;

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

const supplierOrderIsGoods = (g: Goods): SQL =>
  and(
    g.productId != null
      ? eq(supplierOrders.productId, g.productId)
      : g.fbPostId != null
        ? and(isNull(supplierOrders.productId), eq(supplierOrders.fbPostId, g.fbPostId))
        : and(isNull(supplierOrders.productId), isNull(supplierOrders.fbPostId), eq(supplierOrders.name, g.name)),
    g.color ? eq(supplierOrders.color, g.color) : isNull(supplierOrders.color),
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

export type Supply = "waiting" | "ordered" | "arrived";
export const supplyOf = (l: Pick<OrderItem, "arrivedAt" | "supplierOrderId">): Supply => (l.arrivedAt ? "arrived" : l.supplierOrderId ? "ordered" : "waiting");

/** Pieces of an order's lines in each state. */
export function supplyCount(lines: Pick<OrderItem, "arrivedAt" | "supplierOrderId" | "qty">[]) {
  const n = { waiting: 0, ordered: 0, arrived: 0, total: 0 };
  for (const l of lines) {
    n[supplyOf(l)] += l.qty;
    n.total += l.qty;
  }
  return n;
}

const inState = (s: Supply, supplierOrderId?: number) =>
  s === "arrived"
    ? isNotNull(orderItems.arrivedAt)
    : s === "ordered"
      ? and(isNull(orderItems.arrivedAt), eq(orderItems.supplierOrderId, supplierOrderId!))
      : and(isNull(orderItems.arrivedAt), isNull(orderItems.supplierOrderId));

export type LineBase = Pick<OrderItem, "productId" | "name" | "sku" | "price" | "color" | "deliveryTime" | "fbPostId">;
export type LineState = { arrivedAt?: Date; supplierOrderId?: number };

/** Adds pieces to an order: onto its line of the same goods, price and state, or a new line. */
export async function putPieces(tx: Tx, orderId: number, base: LineBase, qty: number, state: LineState) {
  if (qty <= 0) return;
  const s: Supply = state.arrivedAt ? "arrived" : state.supplierOrderId ? "ordered" : "waiting";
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
        inState(s, state.supplierOrderId),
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
    await tx.insert(orderItems).values({ orderId, ...base, qty, arrivedAt: state.arrivedAt ?? null, supplierOrderId: state.supplierOrderId ?? null });
  }
}

/** Moves `n` pieces of a line to another state: the whole line, or a copy with `n` pieces split off it. */
async function movePieces(tx: Tx, line: OrderItem, n: number, set: { arrivedAt?: Date | null; supplierOrderId?: number | null }) {
  if (n >= line.qty) {
    await tx.update(orderItems).set(set).where(eq(orderItems.id, line.id));
    return;
  }
  const copy: Omit<OrderItem, "id"> & { id?: number } = { ...line };
  delete copy.id;
  await tx
    .update(orderItems)
    .set({ qty: line.qty - n })
    .where(eq(orderItems.id, line.id));
  await tx.insert(orderItems).values({ ...copy, qty: n, ...set });
}

/** How many of a product (of its colour) the site still has. */
export async function stockLeft(tx: Db, productId: number, color: string | null) {
  const [p] = await tx.select({ stock: products.stock, colorOptions: products.colorOptions, colorStock: products.colorStock }).from(products).where(eq(products.id, productId)).limit(1);
  if (!p) return 0;
  if (p.colorOptions.length === 0) return Math.max(0, p.stock);
  const index = color ? p.colorOptions.indexOf(color) : -1;
  return index < 0 ? 0 : Math.max(0, Math.min(p.stock, Number(p.colorStock[index] ?? 0)));
}

/** Supplier orders of these goods still on their way, oldest first, with how many of their pieces no order line has yet. */
async function openSupplierOrders(tx: Db, g: Goods) {
  const list = await tx
    .select()
    .from(supplierOrders)
    .where(and(isNull(supplierOrders.arrivedAt), supplierOrderIsGoods(g)))
    .orderBy(asc(supplierOrders.id));
  if (list.length === 0) return [];
  const used = await tx
    .select({ id: orderItems.supplierOrderId, n: sql<number>`coalesce(sum(${orderItems.qty}), 0)` })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(inArray(orderItems.supplierOrderId, list.map((s) => s.id)), ne(orders.status, "cancelled")))
    .groupBy(orderItems.supplierOrderId);
  const usedOf = new Map(used.map((u) => [u.id, Number(u.n)]));
  return list.map((s) => ({ ...s, spare: Math.max(0, s.qty - (usedOf.get(s.id) ?? 0)) }));
}

/** New pieces of goods take the spare ones of a supplier order on its way (the shop ordered more than were asked for). */
export async function takeSpare(tx: Tx, g: Goods, qty: number): Promise<{ supplierOrderId: number; n: number }[]> {
  const out: { supplierOrderId: number; n: number }[] = [];
  let left = qty;
  for (const s of await openSupplierOrders(tx, g)) {
    if (left <= 0) break;
    const n = Math.min(left, s.spare);
    if (n > 0) out.push({ supplierOrderId: s.id, n });
    left -= n;
  }
  return out;
}

/** Lines of these goods in open orders, in the given state, oldest order first: who asked first is served first. */
async function linesOf(tx: Tx, g: Goods, where: SQL) {
  const rows = await tx
    .select({ line: orderItems })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(openFbOrder, lineIsGoods(g), where))
    .orderBy(asc(orders.createdAt), asc(orderItems.id));
  return rows.map((r) => r.line);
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

export type SupplyResult = { pieces: number; complete: number[]; partial: number; spare?: number; backToWaiting?: number; toStock?: number };

/**
 * "Поръчах": `qty` of the goods were ordered from the supplier. The pieces waiting for them in open orders, first
 * asked first, are now on their way; pieces ordered above that wait for the next comments.
 */
export async function orderFromSupplier(g: Goods, qty: number): Promise<SupplyResult & { id: number }> {
  return db.transaction(async (tx) => {
    const name = g.name || (await nameOfGoods(tx, g));
    const [so] = await tx.insert(supplierOrders).values({ productId: g.productId, fbPostId: g.fbPostId, name, color: g.color, qty }).returning();
    let left = qty;
    for (const line of await linesOf(tx, g, and(inState("waiting"), isNull(orders.readyAt))!)) {
      if (left <= 0) break;
      const n = Math.min(left, line.qty);
      await movePieces(tx, line, n, { supplierOrderId: so.id });
      left -= n;
    }
    return { id: so.id, pieces: qty - left, spare: left, complete: [], partial: 0 };
  });
}

/** What the order lines call these goods. */
async function nameOfGoods(tx: Tx, g: Goods) {
  const [line] = await tx.select({ name: orderItems.name }).from(orderItems).where(lineIsGoods(g)).orderBy(asc(orderItems.id)).limit(1);
  return line?.name ?? "Продукт";
}

/** Lines of an order that are now the same goods at the same price and all in the shop become one line again. */
async function mergeArrived(tx: Tx, orderIds: Iterable<number>) {
  for (const orderId of new Set(orderIds)) {
    const lines = await tx
      .select()
      .from(orderItems)
      .where(and(eq(orderItems.orderId, orderId), isNotNull(orderItems.arrivedAt)))
      .orderBy(asc(orderItems.id));
    const first = new Map<string, OrderItem>();
    for (const l of lines) {
      const key = `${goodsKey(goodsOfLine(l))}|${l.price}`;
      const keep = first.get(key);
      if (!keep) {
        first.set(key, l);
        continue;
      }
      keep.qty += l.qty;
      await tx.update(orderItems).set({ qty: keep.qty }).where(eq(orderItems.id, keep.id));
      await tx.delete(orderItems).where(eq(orderItems.id, l.id));
    }
  }
}

/** Splits orders touched by an arrival into the ones now complete and the ones with only part of their goods. */
async function outcome(tx: Tx, touched: Set<number>) {
  await mergeArrived(tx, touched);
  const complete = await completeOrders(tx, touched);
  return { complete, partial: touched.size - complete.length };
}

/**
 * "В магазина са": `qty` pieces of the goods are on the shelf without a supplier order (they were there all along,
 * or came some other way). The waiting pieces in open orders, first asked first, are now in the shop.
 */
export async function goodsInShop(g: Goods, qty: number): Promise<SupplyResult> {
  return db.transaction(async (tx) => {
    const now = new Date();
    const touched = new Set<number>();
    let left = qty;
    for (const line of await linesOf(tx, g, inState("waiting")!)) {
      if (left <= 0) break;
      const n = Math.min(left, line.qty);
      await movePieces(tx, line, n, { arrivedAt: now });
      touched.add(line.orderId);
      left -= n;
    }
    return { pieces: qty - left, ...(await outcome(tx, touched)) };
  });
}

/**
 * "Пристигна": a supplier order came, `received` pieces of it. They go to its order lines, first asked first; lines
 * it does not cover go back to waiting to be ordered, and pieces nobody asked for go to the site's stock.
 */
export async function receiveSupplierOrder(id: number, received: number): Promise<SupplyResult | null> {
  return db.transaction(async (tx) => {
    const [so] = await tx.select().from(supplierOrders).where(eq(supplierOrders.id, id)).limit(1);
    if (!so || so.arrivedAt) return null;
    const now = new Date();
    const rows = await tx
      .select({ line: orderItems })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(and(eq(orderItems.supplierOrderId, id), ne(orders.status, "cancelled")))
      .orderBy(asc(orders.createdAt), asc(orderItems.id));
    const lines = rows.map((r) => r.line);
    // Pieces the admin already marked as in the shop (an order marked ready by hand) are counted as come.
    let left = Math.max(0, received - lines.filter((l) => l.arrivedAt).reduce((s, l) => s + l.qty, 0));
    const touched = new Set<number>();
    let backToWaiting = 0;
    let pieces = 0;
    for (const line of lines) {
      if (line.arrivedAt) continue;
      if (left >= line.qty) {
        await tx.update(orderItems).set({ arrivedAt: now }).where(eq(orderItems.id, line.id));
        left -= line.qty;
        pieces += line.qty;
        touched.add(line.orderId);
      } else {
        if (left > 0) {
          await movePieces(tx, line, left, { arrivedAt: now });
          pieces += left;
          touched.add(line.orderId);
        }
        // Not come: back to waiting to be ordered again.
        await tx.update(orderItems).set({ supplierOrderId: null }).where(eq(orderItems.id, line.id));
        backToWaiting += line.qty - left;
        left = 0;
      }
    }
    // More came than the orders took: the rest is for sale on the site.
    const toStock = so.productId != null && left > 0 && (await moveStock(tx, so.productId, left, so.color)) !== null ? left : 0;
    await tx.update(supplierOrders).set({ received, arrivedAt: now }).where(eq(supplierOrders.id, id));
    return { pieces, backToWaiting, toStock, ...(await outcome(tx, touched)) };
  });
}

/**
 * The order page's „Пристигна“ on one line: its pieces are in the shop now (they came, or were on the shelf after
 * all). `complete` holds the order when that was the last thing it waited for. Lines are not merged here, so the
 * mark can be taken back exactly (lineBack). A line of a supplier order still on its way counts as come when that
 * order arrives (receiveSupplierOrder).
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
 * arrived another way), and only while the order is not marked ready. The line is on its way again, or waiting.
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

/** "Махни": a supplier order entered by mistake, or one that will not come. Its pieces go back to waiting to be ordered. */
export async function removeSupplierOrder(id: number) {
  await db.transaction(async (tx) => {
    const [so] = await tx.select().from(supplierOrders).where(eq(supplierOrders.id, id)).limit(1);
    if (!so || so.arrivedAt) return;
    await tx
      .update(orderItems)
      .set({ supplierOrderId: null })
      .where(eq(orderItems.supplierOrderId, id));
    await tx.delete(supplierOrders).where(eq(supplierOrders.id, id));
  });
}

/** Supplier orders on their way, for "На път": how many pieces open orders have of each and how many orders it completes. */
export async function incomingGoods() {
  const list = await db.select().from(supplierOrders).where(isNull(supplierOrders.arrivedAt)).orderBy(asc(supplierOrders.createdAt));
  if (list.length === 0) return [];
  const lines = await db
    .select({ orderId: orderItems.orderId, supplierOrderId: orderItems.supplierOrderId, arrivedAt: orderItems.arrivedAt, qty: orderItems.qty })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(openFbOrder, isNull(orders.readyAt)));
  // Per order: what is not in the shop yet. An order all of whose missing goods come with one supplier order is completed by it.
  const missing = new Map<number, Set<number | null>>();
  const taken = new Map<number, { pieces: number; people: Set<number> }>();
  for (const l of lines) {
    if (l.supplierOrderId != null) {
      const t = taken.get(l.supplierOrderId) ?? { pieces: 0, people: new Set<number>() };
      if (!l.arrivedAt) {
        t.pieces += l.qty;
        t.people.add(l.orderId);
      }
      taken.set(l.supplierOrderId, t);
    }
    if (l.arrivedAt) continue;
    const m = missing.get(l.orderId) ?? new Set<number | null>();
    m.add(l.supplierOrderId);
    missing.set(l.orderId, m);
  }
  const completes = new Map<number, number>();
  for (const m of missing.values()) {
    const [only] = [...m];
    if (m.size === 1 && only != null) completes.set(only, (completes.get(only) ?? 0) + 1);
  }
  return list.map((s) => ({
    ...s,
    pieces: taken.get(s.id)?.pieces ?? 0,
    people: taken.get(s.id)?.people.size ?? 0,
    completes: completes.get(s.id) ?? 0,
  }));
}
