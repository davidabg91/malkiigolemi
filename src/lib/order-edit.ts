import "server-only";
import { createHash } from "node:crypto";
import { and, asc, eq, getTableColumns, inArray, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db";
import { type Order, type OrderItem, orderItems, orders, products } from "@/db/schema";
import { deliveryNote } from "./availability";
import { holdPayment } from "./card-orders";
import { formatPrice, formatTimestamp, unitPriceFor } from "./format";
import { getLoyaltySettings, redeemable, syncOrderPoints } from "./loyalty";
import { leftOf } from "./on-hand";
import { addNote, isOpen, isPaid, ordersMergedInto, priceTo } from "./order-changes";
import { cardPaid, dueWhere, paidShipping, settle, shippingDue } from "./order-money";
import { pricedColumns } from "./pricing";
import { choiceWord, lineName, matchColor } from "./product-colors";
import { sellable } from "./queries";
import { giveBack, NotEnough, stockMoved, takeStock, whenFree } from "./stock";
import { awaitsCardPayment } from "./stripe";

/**
 * What the admin changes in an order that is not sent yet: its goods (more, fewer, others) and who pays the delivery.
 * First worked out and shown whole, then saved exactly as it was shown, as in lib/order-changes.ts. Prices, quantity
 * prices, delivery, points and the site's count follow the shop's own rules (unitPriceFor, quoteShipping, redeemable,
 * lib/stock.ts). No money moves here: what a paid order comes to above or below the payment is only said.
 */

export type OrderEdit = {
  /** How many pieces each line is to have; 0 takes it out. A line not named stays as it is. */
  lines: { id: number; qty: number }[];
  /** Products of the shop to put in. */
  added: { productId: number; color: string | null; qty: number }[];
  /** Who pays the delivery from now on; left out = as it is. */
  payer?: "shop" | "customer";
};
/** When the change gives the delivery another price by the shop's rules: that one, or the customer's stays. */
export type ShippingAnswer = "new" | "keep";

export type EditSums = { shipping: number; total: number; /** Paid by card, for a paid order. */ paid: number; /** Still to be paid. */ collect: number; /** To be given back of what was paid. */ refund: number };
export type EditLine = { name: string; qty: number; price: number; was: { qty: number; price: number } | null };
export type EditReview = {
  /** Stands for all that is shown here; saving with another one is refused, as the order has changed meanwhile. */
  seen: string;
  /** Every line as it will be, and after them the ones that go (qty 0). */
  lines: EditLine[];
  before: EditSums & { subtotal: number; discount: number };
  after: EditSums & { subtotal: number; discount: number; pointsUsed: number };
  /** Set when the delivery's price changes with the goods: what the order comes to if the customer's price stays. */
  keep: EditSums | null;
  /** The shop pays the delivery of this order. */
  shopPays: boolean;
  /** How the order is paid: by card already, by card later, or on receiving it. */
  money: "paid" | "unpaid" | "cash";
  delivery: string;
};
type Failure = { ok: false; error: string };
const fail = (error: string): Failure => ({ ok: false, error });

/** Why the goods and the delivery's payer cannot be changed, or null when they can. */
export function editBlocker(o: Order): string | null {
  if (!isOpen(o)) return "Поръчката се променя само докато не е изпратена.";
  if (o.refundedAt) return "Парите за тази поръчка са върнати.";
  if (o.trackingNumber) return `Поръчката вече има товарителница ${o.trackingNumber} със старата сума. Първо я анулирай, после промени поръчката и направи нова.`;
  return null;
}

const MAX_QTY = 99;
const loadOrder = (id: number) => db.query.orders.findFirst({ where: eq(orders.id, id), with: { items: { orderBy: asc(orderItems.id), with: { product: { columns: { name: true, description: true } } } } } });
type Loaded = NonNullable<Awaited<ReturnType<typeof loadOrder>>>;
type Product = Awaited<ReturnType<typeof loadProducts>>[number];
const loadProducts = (ids: number[]) =>
  db
    .select({ ...getTableColumns(products), ...pricedColumns, sells: sellable })
    .from(products)
    .where(inArray(products.id, ids));

/** A line as it is to be: one the order has (`old`) or a new one. */
type Wanted = Pick<OrderItem, "productId" | "name" | "sku" | "color" | "deliveryTime" | "fbPostId" | "price" | "qty"> & { old: Loaded["items"][number] | null; product: { name: string; description: string } | null };

const pieces = (list: { productId: number | null; qty: number }[]) => {
  const sum = new Map<number, number>();
  for (const l of list) if (l.productId != null) sum.set(l.productId, (sum.get(l.productId) ?? 0) + l.qty);
  return sum;
};

/** The lines after the change, priced, or what is wrong with what was asked. */
async function wantedLines(order: Loaded, edit: OrderEdit): Promise<Failure | { ok: true; lines: Wanted[] }> {
  const qtyOf = new Map(edit.lines.map((l) => [l.id, l.qty]));
  if ([...qtyOf.keys()].some((id) => !order.items.some((i) => i.id === id))) return fail("Междувременно продуктите в поръчката се промениха. Затвори и отвори прозореца пак.");
  const asked = [...qtyOf.values(), ...edit.added.map((a) => a.qty)];
  if (asked.some((n) => !Number.isInteger(n) || n < 0 || n > MAX_QTY)) return fail(`Броят е от 1 до ${MAX_QTY}.`);

  const lines: Wanted[] = order.items.map((i) => ({ productId: i.productId, name: i.name, sku: i.sku, color: i.color, deliveryTime: i.deliveryTime, fbPostId: i.fbPostId, price: i.price, qty: qtyOf.get(i.id) ?? i.qty, old: i, product: i.product }));
  const ids = [...new Set([...order.items, ...edit.added].map((l) => l.productId).filter((id) => id != null))];
  const rows = new Map<number, Product>((ids.length ? await loadProducts(ids) : []).map((p) => [p.id, p]));

  for (const a of edit.added) {
    if (a.qty === 0) continue;
    const p = rows.get(a.productId);
    if (!p || !p.sells) return fail("Някой от добавените продукти вече не се предлага в сайта. Махни го и избери друг.");
    const color = matchColor(p.colorOptions, a.color);
    if (p.colorOptions.length > 0 && !color) return fail(`Избери ${choiceWord(p.colorOptions)} за „${p.name}“.`);
    // More of what the order has already goes on its line.
    const same = lines.find((l) => l.productId === p.id && l.color === color && l.qty > 0);
    if (same) same.qty += a.qty;
    else lines.push({ productId: p.id, name: `${p.name} ${p.unit}`.trim(), sku: p.sku, color, deliveryTime: deliveryNote(p), fbPostId: null, price: 0, qty: a.qty, old: null, product: p });
  }
  if (lines.some((l) => l.qty > MAX_QTY)) return fail(`Броят е от 1 до ${MAX_QTY}.`);
  if (!lines.some((l) => l.qty > 0)) return fail("Последният продукт не се маха. Ако клиентът не иска нищо, откажи поръчката от „Статус“.");

  // The quantity price counts all the pieces of a product together, as at the checkout.
  const before = pieces(order.items);
  const now = pieces(lines);
  for (const l of lines) {
    const p = l.productId == null ? undefined : rows.get(l.productId);
    if (!p || l.qty === 0) continue;
    const price = unitPriceFor(p, now.get(p.id)!, l.color);
    if (!l.old) l.price = price;
    else if (before.get(p.id) !== now.get(p.id) && price !== unitPriceFor(p, before.get(p.id)!, l.color)) {
      // The price agreed with the customer stays, unless the other number of pieces has another price; more pieces
      // never make them dearer.
      l.price = now.get(p.id)! > before.get(p.id)! ? Math.min(l.price, price) : price;
    }
  }

  const short = shortOf(order, lines, rows);
  return short ? fail(short) : { ok: true, lines };
}

/** How many of a line's pieces taken from the site's count stay on it when it gets another number of pieces. */
const staysTaken = (old: OrderItem, qty: number) => Math.min(old.stockTaken ?? 0, qty);
/** Whether a line has to do with the site's count: one from the Facebook group never does, and nothing new in such an order. */
const onSite = (order: Order, l: Pick<Wanted, "old">) => (l.old ? l.old.stockTaken !== null : order.source !== "facebook");

/** What the site has too little of for the change, in words, or null. */
function shortOf(order: Order, lines: Wanted[], rows: Map<number, Product>) {
  const need = new Map<string, { p: Product; line: Wanted; n: number }>();
  for (const line of lines) {
    const p = line.productId == null ? undefined : rows.get(line.productId);
    if (!p || !onSite(order, line)) continue;
    const more = Math.max(0, line.qty - (line.old?.qty ?? 0));
    const back = line.old ? line.old.stockTaken! - staysTaken(line.old, line.qty) : 0;
    const key = `${p.id}|${line.color ?? ""}`;
    need.set(key, { p, line, n: (need.get(key)?.n ?? 0) + more - back });
  }
  const said = [...need.values()].flatMap(({ p, line, n }) => {
    const left = n > 0 ? leftOf(p, line.color) : null;
    if (left === null || left >= n) return [];
    const name = `„${lineName(line.name, line.color)}“`;
    return [left === 0 ? `От ${name} няма повече наличност в сайта.` : `От ${name} в сайта ${left === 1 ? "има още само 1 брой" : `има още само ${left} броя`}.`];
  });
  return said.length ? `${said.join(" ")} Ако имаш повече, първо поправи бройката на продукта.` : null;
}

type Result = { subtotal: number; discount: number; pointsUsed: number; shipping: number; total: number; dueOnDelivery: number; refundDue: number; goodsDue: number };

/** Works out the whole change against the order as it is now. Saves nothing. */
async function workOut(orderId: number, edit: OrderEdit) {
  const order = await loadOrder(orderId);
  if (!order) return fail("Поръчката не е намерена.");
  const blocker = editBlocker(order);
  if (blocker) return fail(blocker);
  const wanted = await wantedLines(order, edit);
  if (!wanted.ok) return wanted;
  const all = wanted.lines;
  const kept = all.filter((l) => l.qty > 0);
  const goodsChanged = all.some((l) => !l.old || l.old.qty !== l.qty || l.old.price !== l.price);

  const subtotal = kept.reduce((sum, l) => sum + l.price * l.qty, 0);
  // Points pay for a share of the goods only: with fewer goods the ones above it go back to the customer.
  let { discount, pointsUsed } = order;
  if (discount > 0 && subtotal < order.subtotal) {
    const now = redeemable(pointsUsed, subtotal, { ...(await getLoyaltySettings()), enabled: true });
    if (now.discount < discount) ({ discount, points: pointsUsed } = now);
  }

  // The delivery: free for the customer when the shop pays it, else by the shop's rules for the goods there are now.
  const pickup = order.delivery === "store";
  if (edit.payer && pickup) return fail("Поръчката се взима от магазина: няма доставка за плащане.");
  const shopPays = !pickup && (edit.payer === "shop" || (!edit.payer && order.shopPaysShipping));
  const payment = order.payment === "card" ? "card" : "cod";
  let shipping = order.shipping;
  if (shopPays) shipping = 0;
  else if (!pickup && (goodsChanged || edit.payer === "customer")) {
    const [was, now] = await Promise.all([priceTo(order, payment, order.subtotal, order.items), priceTo(order, payment, subtotal, kept)]);
    // A price that these goods do not change stays what the customer was told.
    if (edit.payer === "customer" || was !== now) shipping = now;
    if (edit.payer === "customer" && now === 0) return fail("По правилата на сайта доставката на тази поръчка е безплатна, затова няма какво да плати клиентът.");
  }
  if (!goodsChanged && shipping === order.shipping && shopPays === order.shopPaysShipping) return fail("Нищо не е сменено.");

  const paid = isPaid(order) ? cardPaid(order) : null;
  const sumsWith = (shipping: number): Result => {
    const total = Math.max(0, subtotal + shipping - discount);
    const base = { subtotal, discount, pointsUsed, shipping, total };
    if (paid === null) return { ...base, dueOnDelivery: 0, refundDue: 0, goodsDue: 0 };
    // Above what was paid for the delivery is the delivery's part; the money left over from the goods covers it first.
    const left = total - paid;
    const forDelivery = Math.min(Math.max(0, shipping - paidShipping(order)), Math.max(0, left));
    return { ...base, ...settle(forDelivery, left - forDelivery) };
  };
  const shown = (r: Result): EditSums => ({ shipping: r.shipping, total: r.total, paid: paid ?? 0, collect: paid === null ? r.total : r.dueOnDelivery, refund: r.refundDue });
  const result = sumsWith(shipping);
  const other = !edit.payer && shipping !== order.shipping ? sumsWith(order.shipping) : null;

  const review: EditReview = {
    seen: "",
    lines: [...kept, ...all.filter((l) => l.qty === 0)].map((l) => ({ name: lineName(l.name, l.color), qty: l.qty, price: l.price, was: l.old && { qty: l.old.qty, price: l.old.price } })),
    before: { ...shown(order), subtotal: order.subtotal, discount: order.discount },
    after: { ...shown(result), subtotal, discount, pointsUsed },
    keep: other && shown(other),
    shopPays,
    money: paid !== null ? "paid" : payment === "card" ? "unpaid" : "cash",
    delivery: order.delivery,
  };
  review.seen = createHash("sha1")
    .update(JSON.stringify([review, all.map((l) => [l.old?.id, l.productId, l.color])]))
    .digest("hex");
  return { ok: true as const, order, all, result, other, goodsChanged, shopPays, review };
}

export type EditReviewResult = Failure | { ok: true; review: EditReview };

/** What the change would do, before it is made. */
export async function reviewOrderEdit(orderId: number, edit: OrderEdit): Promise<EditReviewResult> {
  const w = await workOut(orderId, edit);
  return w.ok ? { ok: true, review: w.review } : w;
}

/** The change in words, for the order's note: what was put in, taken out and how many pieces became how many. */
function changeText(all: Wanted[]) {
  const name = (l: Wanted) => lineName(l.name, l.color);
  const added = all.filter((l) => !l.old && l.qty > 0).map((l) => `${name(l)} × ${l.qty}`);
  const gone = all.filter((l) => l.old && l.qty === 0).map((l) => `${name(l)} × ${l.old!.qty}`);
  const other = all.filter((l) => l.old && l.qty > 0 && l.old.qty !== l.qty).map((l) => `${name(l)}: от ${l.old!.qty} на ${l.qty} бр`);
  return [added.length && `Добавено: ${added.join(", ")}.`, gone.length && `Махнато: ${gone.join(", ")}.`, other.length && `Променен брой: ${other.join(", ")}.`].filter(Boolean).join(" ");
}

class Changed extends Error {}
const JUST_CHANGED = "Междувременно поръчката се промени. Нищо не е записано: виж прегледа отново.";

/**
 * Saves the change the admin has looked over (`seen` of its review), all of it or nothing. The payment page of an order
 * that is not paid yet is closed first and opened again for the new sum, so that the old one cannot be paid.
 */
export async function saveOrderEdit(orderId: number, edit: OrderEdit, answer: ShippingAnswer, seen: string): Promise<Failure | { ok: true; goods: boolean }> {
  const w = await workOut(orderId, edit);
  if (!w.ok) return w;
  if (w.review.seen !== seen) return fail(JUST_CHANGED);
  const { order, all, goodsChanged, shopPays } = w;
  const r = answer === "keep" && w.other ? w.other : w.result;

  const said = [goodsChanged && changeText(all)];
  if (edit.payer === "shop") said.push("Доставката е за сметка на магазина.");
  else if (r.shipping !== order.shipping) said.push(`Доставката става ${r.shipping === 0 ? "безплатна" : formatPrice(r.shipping)}.`);
  if (r.total !== order.total) said.push(`Общо: от ${formatPrice(order.total)} на ${formatPrice(r.total)}.`);
  if (r.dueOnDelivery > 0) said.push(`Доплаща се ${formatPrice(r.dueOnDelivery)} ${dueWhere(order.delivery)}.`);
  if (r.refundDue > 0) said.push(`За връщане по картата: ${formatPrice(r.refundDue)}.`);
  const note = addNote(order.note, `Поръчката е променена на ${formatTimestamp(new Date())}. ${said.filter(Boolean).join(" ")}`);

  const held = await holdPayment(order);
  if (!held.ok) return held;

  let counted = false;
  const save = () =>
    db.transaction(async (tx) => {
      counted = false;
      const { subtotal, discount, pointsUsed, shipping, total, dueOnDelivery, refundDue, goodsDue } = r;
      const saved = await tx
        .update(orders)
        .set({ subtotal, discount, pointsUsed, shipping, total, dueOnDelivery, refundDue, goodsDue, shopPaysShipping: shopPays, note })
        // Only while it is as it was read: not sent, paid, cancelled or changed meanwhile.
        .where(
          and(
            eq(orders.id, order.id),
            eq(orders.status, order.status),
            eq(orders.total, order.total),
            eq(orders.shipping, order.shipping),
            eq(orders.payment, order.payment),
            order.paidAt ? isNotNull(orders.paidAt) : isNull(orders.paidAt),
            isNull(orders.refundedAt),
            isNull(orders.trackingNumber),
            // The customer has opened a new payment page for the old sum.
            awaitsCardPayment(order) ? isNull(orders.stripeSessionId) : undefined,
          ),
        )
        .returning({ id: orders.id });
      if (!saved.length) throw new Changed();
      const now = await tx.select().from(orderItems).where(eq(orderItems.orderId, order.id)).orderBy(asc(orderItems.id));
      const same = (a: OrderItem[]) => JSON.stringify(a.map((i) => [i.id, i.qty, i.price, i.stockTaken, i.arrivedAt?.getTime() ?? null]));
      if (same(now) !== same(order.items)) throw new Changed();

      // What is given up goes back to the site's count first: it may be what the rest needs.
      for (const { old, qty } of all) {
        if (!old || qty >= old.qty) continue;
        const stays = staysTaken(old, qty);
        if (old.stockTaken && (await giveBack(tx, old, old.stockTaken - stays)) > 0) counted = true;
        if (qty === 0) await tx.delete(orderItems).where(eq(orderItems.id, old.id));
        else await tx.update(orderItems).set({ qty, stockTaken: old.stockTaken === null ? null : stays }).where(eq(orderItems.id, old.id));
      }
      for (const l of all) {
        const { old, qty, price } = l;
        if (qty === 0) continue;
        const more = qty - (old?.qty ?? 0);
        const taken = more > 0 && onSite(order, l) ? await takeStock(tx, { productId: l.productId, color: l.color, qty: more }) : 0;
        if (taken > 0) counted = true;
        const line = { orderId: order.id, productId: l.productId, name: l.name, sku: l.sku, color: l.color, deliveryTime: l.deliveryTime, fbPostId: l.fbPostId, price };
        if (!old) {
          // Added while the order already waits in the shop: the goods are there too.
          await tx.insert(orderItems).values({ ...line, qty, arrivedAt: order.readyAt, stockTaken: onSite(order, l) ? taken : null });
        } else if (more > 0 && old.arrivedAt && order.source === "facebook" && !order.readyAt) {
          // The pieces that have come stay marked so; the new ones are still on their way.
          await tx.insert(orderItems).values({ ...line, qty: more, mergedFromId: old.mergedFromId, stockTaken: old.stockTaken === null ? null : taken });
          if (price !== old.price) await tx.update(orderItems).set({ price }).where(eq(orderItems.id, old.id));
        } else if (more > 0) {
          // More pieces than the customer was written about: the line counts as not written about again.
          await tx.update(orderItems).set({ qty, price, notifiedAt: null, stockTaken: old.stockTaken === null ? null : old.stockTaken + taken }).where(eq(orderItems.id, old.id));
        } else if (price !== old.price) await tx.update(orderItems).set({ price }).where(eq(orderItems.id, old.id));
      }
      if (pointsUsed !== order.pointsUsed) await syncOrderPoints(tx, order.id);
    });
  try {
    await whenFree(save);
  } catch (e) {
    if (e instanceof Changed) return fail(JUST_CHANGED);
    if (e instanceof NotEnough) return fail("Наличността в сайта току-що се промени и вече не стига. Нищо не е записано: виж прегледа отново.");
    console.error("Changing the order failed", order.number, e);
    return fail("Поръчката не можа да се запише. Нищо не е сменено. Опитай пак.");
  } finally {
    await held.reopen();
  }
  if (counted) stockMoved();
  return { ok: true, goods: goodsChanged };
}

/**
 * The admin has settled the difference by hand: gave back what was too much (from Stripe), or got what was missing.
 * From now on the whole sum of the order counts as paid.
 */
export async function markSettled(orderId: number, side: "refund" | "due", amount: number): Promise<Failure | { ok: true }> {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order || !isPaid(order) || !["new", "confirmed", "shipped", "delivered"].includes(order.status)) return fail("Поръчката вече е друга. Обнови страницата.");
  const now = side === "refund" ? order.refundDue : order.dueOnDelivery;
  if (now <= 0 || now !== amount) return fail("Разликата вече е друга. Обнови страницата.");
  // The waybill says that the courier collects it: taken off the order only, it would be asked of the customer twice.
  if (side === "due" && order.trackingNumber && order.delivery !== "box") return fail(`Сумата е в товарителница ${order.trackingNumber} и куриерът ще я поиска. Първо анулирай товарителницата.`);
  const line = side === "refund" ? `Върнати на клиента: ${formatPrice(amount)}` : `Доплатени от клиента: ${formatPrice(amount)}`;
  const merged = await ordersMergedInto(order.id);
  return db.transaction(async (tx) => {
    const saved = await tx
      .update(orders)
      .set({ dueOnDelivery: 0, refundDue: 0, goodsDue: 0, note: addNote(order.note, `${line}, отбелязано на ${formatTimestamp(new Date())}.`) })
      .where(and(eq(orders.id, order.id), eq(orders.total, order.total), eq(orders.dueOnDelivery, order.dueOnDelivery), eq(orders.refundDue, order.refundDue), isNull(orders.refundedAt)))
      .returning({ id: orders.id });
    if (!saved.length) return fail("Поръчката току-що се промени. Обнови страницата.");
    // An order that was put into this one keeps its own sums for being taken out again: its goods are settled with these.
    for (const m of merged) if (m.goodsDue !== 0) await tx.update(orders).set(settle(shippingDue(m), 0)).where(eq(orders.id, m.id));
    return { ok: true };
  });
}
