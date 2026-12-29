import "server-only";
import { createHash } from "node:crypto";
import { and, asc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { type Order, type OrderItem, orderItems, orders } from "@/db/schema";
import { BoxNowError } from "./boxnow";
import { cancelBoxNowParcel } from "./boxnow-shipments";
import { savedOffice } from "./courier-offices";
import { buyerOf, sameBuyer } from "./customer-orders";
import { type CourierId, courierName, getCouriersForDelivery } from "./couriers";
import { getActiveCouriersConfig } from "./couriers-server";
import { quoteShipping } from "./delivery-quote";
import { EcontError } from "./econt";
import { normalizePhone } from "./flags";
import { formatPrice, formatTimestamp } from "./format";
import { cardPaid, dueWhere, paidShipping, settle, shippingDue } from "./order-money";
import { freeOffersOfProducts } from "./pricing";
import { lineName } from "./product-colors";
import type { WeighedLine } from "./product-weight";
import { deleteWaybill } from "./shipments";
import { type DeliveryId, STORE } from "./site";
import { awaitsCardPayment } from "./stripe";

/**
 * Changes the shop makes to an order that is not sent yet, without cancelling it: another courier or place, and two
 * orders of one customer put together to travel in one parcel. No money moves here: what was paid by card stays paid
 * and the order's total stays the sum that was paid. (Cancelling is what gives money back, see lib/order-status.ts.)
 */

const OPEN = ["new", "confirmed"] as const;
export const isOpen = (o: Pick<Order, "status">) => (OPEN as readonly string[]).includes(o.status);
export const addNote = (note: string | null, line: string) => (note ? `${note}\n${line}` : line);
/** Paid by card, and the money is still with the shop. */
export const isPaid = (o: Pick<Order, "payment" | "paidAt" | "refundedAt">) => o.payment === "card" && o.paidAt != null && o.refundedAt == null;

// ── Another courier or place ──────────────────────────────────────────────

export type DeliveryChange = { delivery: DeliveryId; courier: string | null; officeCode: string | null; city: string; address: string };
type Failure = { ok: false; error: string; field?: "courier" | "office" | "city" | "address" };
/** What the order would come to; for an order already paid by card, `due` is what is still to be collected and `refund` what is to be given back. */
export type DeliverySums = { shipping: number; due: number; refund: number; total: number };
/** The admin's answer when the new delivery has another price: the customer's stays as it is, or they pay the new one. */
export type DeliveryFee = "keep" | "charge";

/** The couriers whose parcel we can cancel by ourselves. */
const cancelParcelAt = { econt: deleteWaybill, boxnow: cancelBoxNowParcel } as const;
const canCancelParcel = (courier: string | null): courier is keyof typeof cancelParcelAt => courier === "econt" || courier === "boxnow";

/** Why the delivery of an order cannot be changed, or null when it can. */
export function deliveryChangeBlocker(o: Order): string | null {
  if (!isOpen(o)) return "Доставката се сменя само докато поръчката не е изпратена.";
  if (o.refundedAt) return "Парите за тази поръчка са върнати.";
  if (awaitsCardPayment(o)) return "Клиентът още не е платил с карта. Доставката може да се смени, след като плати.";
  if (o.trackingNumber && !canCancelParcel(o.courier)) return `Поръчката вече има товарителница ${o.trackingNumber}. Първо я анулирай при куриера.`;
  return null;
}

/** Where an order goes, in a few words: "Еконт, Плевен — Сторгозия" or "вземане от магазина". */
export function placeOf(o: Pick<Order, "delivery" | "courier" | "officeName" | "city" | "address">) {
  if (o.delivery === "store") return "вземане от магазина";
  const courier = courierName(o.courier);
  const place = o.officeName || [o.city, o.address].filter(Boolean).join(", ");
  return courier && !place.toLowerCase().includes(courier.toLowerCase()) ? `${courier}, ${place}` : place;
}

/** The same in full, for the admin to check: what kind of place, whose, which one and where. */
export function fullPlaceOf(o: Pick<Order, "delivery" | "courier" | "officeName" | "city" | "address">) {
  if (o.delivery === "store") return "Вземане от магазина";
  const courier = courierName(o.courier) ?? "куриер";
  const where = [o.officeName, o.city && !o.address.includes(o.city) && !o.officeName?.includes(o.city) ? o.city : null, o.address].filter(Boolean).join(", ");
  return `${o.delivery === "box" ? `Автомат на ${courier}` : o.delivery === "office" ? `Офис на ${courier}` : `До адрес ${"сз".includes(courier[0].toLowerCase()) ? "със" : "с"} ${courier}`}: ${where}`;
}

export type Lines = (WeighedLine & { productId: number | null })[];

/** Checks the choice against the real lists: the place as an order keeps it, or what is wrong with it. */
function placeFor(c: DeliveryChange, payment: "card" | "cod") {
  const fail = (error: string, field?: Failure["field"]): Failure => ({ ok: false, error, field });
  const pickup = c.delivery === "store";
  if (!pickup && !getCouriersForDelivery(c.delivery).some((x) => x.id === c.courier)) return fail("Избери куриер.", "courier");
  // The shop's own rule, as at the checkout.
  if (c.delivery === "box" && payment !== "card") return fail("До автомат се изпращат само поръчки, платени с карта.", "courier");
  const office = savedOffice(c.delivery, c.courier, c.officeCode);
  if ((c.delivery === "office" || c.delivery === "box") && !office) return fail(c.delivery === "box" ? "Избери автомат от списъка." : "Избери офис от списъка.", "office");
  if (c.delivery === "address" && c.city.trim().length < 2) return fail("Въведи населено място.", "city");
  if (c.delivery === "address" && c.address.trim().length < 3) return fail("Въведи адрес.", "address");

  const to = {
    delivery: c.delivery as string,
    courier: pickup ? null : c.courier,
    officeCode: office?.code ?? null,
    officeName: office?.name ?? null,
    city: pickup ? STORE.city : (office?.city ?? c.city.trim()),
    address: pickup ? STORE.address : (office?.address ?? c.address.trim()),
  };
  return { ok: true as const, to };
}

/** What the delivery there costs the customer by the shop's rules. */
export async function priceTo(to: Pick<Order, "delivery" | "courier" | "officeCode" | "city">, payment: "card" | "cod", subtotal: number, lines: Lines) {
  const free = await freeOffersOfProducts(lines.map((l) => l.productId));
  return (await quoteShipping({ ...to, payment, subtotal, items: lines, free })).shipping;
}

/**
 * An order whose payment by card was never finished, sent another way and paid on receiving it: what the customer
 * chose on the order's page (a locker takes prepaid parcels only, so from there another place is needed).
 */
export async function cashDelivery(order: Order, c: DeliveryChange) {
  const place = placeFor(c, "cod");
  if (!place.ok) return place;
  if (c.courier && c.delivery !== "store" && !(await getActiveCouriersConfig())[c.courier as CourierId]) return { ok: false as const, error: "Този куриер в момента не се предлага. Избери друг.", field: "courier" as const };
  const lines = await db.query.orderItems.findMany({ where: eq(orderItems.orderId, order.id), with: { product: { columns: { name: true, description: true } } } });
  // The shop had taken the delivery on: the customer's choice of another place does not take that back.
  const shipping = order.shopPaysShipping ? 0 : await priceTo(place.to, "cod", order.subtotal, lines);
  const paying = c.delivery === "store" ? "в магазина" : "при получаване";
  return {
    ok: true as const,
    to: place.to,
    shipping,
    total: Math.max(0, order.subtotal + shipping - order.discount),
    note: addNote(order.note, `Сменено от страницата на поръчката на ${formatTimestamp(new Date())}: ${placeOf(order)}, с карта → ${placeOf(place.to)}, плащане ${paying}.`),
  };
}

/** What the order would become with another delivery. `lines`: all that travels in it. */
async function plan(order: Order, lines: Lines, c: DeliveryChange) {
  const pickup = c.delivery === "store";
  const payment = order.payment === "card" ? "card" : "cod";
  const place = placeFor(c, payment);
  if (!place.ok) return place;
  const { to } = place;
  if (to.delivery === order.delivery && to.courier === order.courier && to.officeCode === order.officeCode && to.city === order.city && to.address === order.address) {
    return { ok: false as const, error: "Това е сегашната доставка на поръчката." };
  }

  const price = await priceTo(to, payment, order.subtotal, lines);
  // What changed goods left to settle stays, whatever the delivery is.
  const sums = (shipping: number, due = 0): DeliverySums => {
    const left = settle(due, order.goodsDue);
    return { shipping, due: left.dueOnDelivery, refund: left.refundDue, total: Math.max(0, order.subtotal + shipping - order.discount) };
  };
  if (order.payment === "card") {
    // What was paid by card stays paid, whatever the new delivery costs. Only a dearer one leaves something to
    // choose, and not to a locker: nothing can be collected there.
    const paid = paidShipping(order);
    return { ok: true as const, to, price, keep: sums(paid), charge: price > paid && c.delivery !== "box" ? sums(price, price - paid) : null };
  }
  // Taken from the shop: there is no delivery to pay.
  if (pickup || price === order.shipping) return { ok: true as const, to, price, keep: sums(price), charge: null };
  return { ok: true as const, to, price, keep: sums(order.shipping), charge: sums(price) };
}

// ── Two orders in one parcel ──────────────────────────────────────────────

/** Carries a message for the admin out of a transaction, which is then undone. */
class ChangeError extends Error {}

/** The orders that were put into this one, oldest first. */
export const ordersMergedInto = (orderId: number) => db.select().from(orders).where(eq(orders.mergedIntoId, orderId)).orderBy(asc(orders.id));

/** Why `other` cannot be put into `main`, or null when it can. */
function mergeBlocker(main: Order, other: Order): string | null {
  if (!isOpen(main) || !isOpen(other)) return "Обединяват се само поръчки, които още не са изпратени.";
  if (main.trackingNumber) return `Тази поръчка вече има товарителница ${main.trackingNumber}. Първо я анулирай от „Доставка & Товарителница“, после обедини и направи нова.`;
  if (other.trackingNumber) return `Тя вече има товарителница ${other.trackingNumber}. Отвори я, анулирай товарителницата и се върни тук.`;
  if (main.readyAt || other.readyAt) return "Едната вече чака клиента в магазина.";
  if (main.refundedAt || other.refundedAt) return "Парите за едната вече са върнати.";
  const unpaid = (o: Order) => o.payment === "card" && !o.paidAt;
  if (unpaid(other)) return "Тя още не е платена с карта.";
  if (unpaid(main)) return "Тази поръчка още не е платена с карта.";
  if (main.payment !== other.payment) return "Едната е платена с карта, а другата е с наложен платеж. Обединяват се само поръчки с еднакво плащане.";
  return null;
}

export type MergeCandidate = Order & { items: OrderItem[]; blocker: string | null };

/** The customer's other orders that are not sent yet, each with the reason when it cannot be put into this one. */
export async function mergeCandidates(main: Order): Promise<MergeCandidate[]> {
  if (!isOpen(main)) return [];
  const digits = normalizePhone(main.phone).slice(-8);
  const email = main.email.trim().toLowerCase();
  const found = await db.query.orders.findMany({
    where: and(
      ne(orders.id, main.id),
      inArray(orders.status, [...OPEN]),
      or(
        main.userId != null ? eq(orders.userId, main.userId) : undefined,
        digits.length === 8 ? sql`replace(replace(replace(replace(${orders.phone}, ' ', ''), '-', ''), '+', ''), '/', '') like ${`%${digits}`}` : undefined,
        email ? eq(sql`lower(${orders.email})`, email) : undefined,
        // None of the three is known: nobody else can be told to be this customer.
        sql`0`,
      ),
    ),
    orderBy: asc(orders.id),
    limit: 20,
    with: { items: true },
  });
  const buyer = buyerOf(main);
  const same = found.filter((o) => sameBuyer(buyer, buyerOf(o)));
  if (same.length === 0) return [];
  const holders = await db
    .select({ into: orders.mergedIntoId })
    .from(orders)
    .where(
      inArray(
        orders.mergedIntoId,
        same.map((o) => o.id),
      ),
    );
  const holds = new Set(holders.map((h) => h.into));
  return same.map((o) => ({ ...o, blocker: mergeBlocker(main, o) ?? (holds.has(o.id) ? HOLDS_OTHERS : null) }));
}

const HOLDS_OTHERS = "В нея вече има обединена поръчка. Отвори нея и добави тази там.";
export const JUST_CHANGED = "Една от поръчките току-що се промени. Обнови страницата и опитай отново.";

type MergeResult = { ok: true; number: string } | { ok: false; error: string };

async function inOneGo(work: (tx: Parameters<Parameters<(typeof db)["transaction"]>[0]>[0]) => Promise<string>): Promise<MergeResult> {
  try {
    return { ok: true, number: await db.transaction(work) };
  } catch (e) {
    if (e instanceof ChangeError) return { ok: false, error: e.message };
    throw e;
  }
}

// ── The admin's change: first shown whole, then saved exactly as it was shown ─

/** What the admin asked for: orders to put into this one, another delivery, or both. */
export type OrderChange = { mergeIds: number[]; delivery: DeliveryChange | null; fee?: DeliveryFee };

/** Everything the change does, for the admin to look over before it is saved (components/admin/OrderWizard.tsx). */
export type ChangeReview = {
  /** Stands for all that is shown here. Saving with another one is refused: the orders have changed meanwhile. */
  seen: string;
  card: boolean;
  /** Set when the new delivery has another price than the customer's: they keep theirs, or pay the new one. */
  ask: { now: number; price: number; keep: DeliverySums; charge: DeliverySums } | null;
  /** For a paid order sent to a locker: the part of the price the shop takes on, as nothing can be collected there. */
  shopPays: number;
  /** The orders as they are now, this one first. `paid`: by card; `collect`: on receiving. */
  before: { number: string; place: string; shipping: number; total: number; paid: number; collect: number }[];
  /** The one order that is left in the end. */
  after: {
    number: string;
    name: string;
    phone: string;
    email: string;
    place: string;
    pickup: boolean;
    lines: { name: string; qty: number; sum: number; from: string }[];
    subtotal: number;
    discount: number;
    pointsUsed: number;
    shipping: number;
    total: number;
    paid: number;
    collect: number;
    /** To be given back of what was paid by card, because of goods changed earlier. */
    refund: number;
    /** The day it is to be sent on, when one is agreed (lib/ship-day.ts). */
    shipOn: string | null;
  };
  /** The parcel already announced to the old courier, which is cancelled there. */
  parcel: { number: string; courier: string } | null;
};

/**
 * Orders paid by card keep all their payments, so the total stays what was paid. What is still to be collected for a
 * delivery (cash on delivery, or `dueOnDelivery`) is the main order's only: there is one parcel.
 */
function joinOrders(main: Order, others: Order[]): Order {
  const all = [main, ...others];
  const sum = (f: (o: Order) => number) => all.reduce((n, o) => n + f(o), 0);
  const subtotal = sum((o) => o.subtotal);
  const discount = sum((o) => o.discount);
  const shipping = main.payment === "card" ? main.shipping + others.reduce((n, o) => n + paidShipping(o), 0) : main.shipping;
  // The admins' own notes stand together; the parcel goes on the main order's day, or else on the earliest of the others'.
  const adminNote = [main.adminNote?.trim(), ...others.map((o) => o.adminNote?.trim() && `${o.number}: ${o.adminNote.trim()}`)].filter(Boolean).join("\n");
  return {
    ...main,
    ...settle(shippingDue(main), sum((o) => o.goodsDue)),
    adminNote: adminNote || null,
    shipOn: main.shipOn ?? others.map((o) => o.shipOn).filter((d) => d != null).sort()[0] ?? null,
    subtotal,
    discount,
    pointsUsed: sum((o) => o.pointsUsed),
    shipping,
    total: Math.max(0, subtotal + shipping - discount),
    // What only the other ones knew: the profile for the points, and a way to reach the customer.
    userId: main.userId ?? others.find((o) => o.userId != null)?.userId ?? null,
    email: all.find((o) => o.email.trim())?.email ?? "",
    phone: all.find((o) => o.phone.trim())?.phone ?? "",
    pushSubscriptionId: main.pushSubscriptionId ?? others.find((o) => o.pushSubscriptionId != null)?.pushSubscriptionId ?? null,
  };
}

const paidByCard = (o: Order) => (isPaid(o) ? cardPaid(o) : 0);
const toCollect = (o: Order) => (o.payment === "card" ? o.dueOnDelivery : o.total);

/** Checks the whole change against the orders as they are now and works out what comes of it. Saves nothing. */
async function workOut(mainId: number, change: OrderChange) {
  const fail = (error: string): Failure => ({ ok: false, error });
  const ids = [...new Set(change.mergeIds)];
  if (ids.includes(mainId)) return fail("Поръчката не може да се обедини със себе си.");
  if (ids.length === 0 && !change.delivery) return fail("Нищо не е сменено.");
  const rows = await db.query.orders.findMany({ where: inArray(orders.id, [mainId, ...ids]), with: { items: { orderBy: asc(orderItems.id), with: { product: { columns: { name: true, description: true } } } } } });
  const main = rows.find((o) => o.id === mainId);
  const others = ids.flatMap((id) => rows.filter((o) => o.id === id));
  if (!main || others.length !== ids.length) return fail("Поръчката не е намерена.");
  const blocked = change.delivery ? deliveryChangeBlocker(main) : null;
  if (blocked) return fail(blocked);
  for (const other of others) {
    if (!sameBuyer(buyerOf(main), buyerOf(other))) return fail(`Поръчка ${other.number} е на друг клиент.`);
    const blocker = mergeBlocker(main, other);
    if (blocker) return fail(`${other.number}: ${blocker}`);
  }
  if (ids.length) {
    const [held] = await db.select({ into: orders.mergedIntoId }).from(orders).where(inArray(orders.mergedIntoId, ids)).limit(1);
    if (held) return fail(`${others.find((o) => o.id === held.into)?.number}: ${HOLDS_OTHERS}`);
  }

  const joined = joinOrders(main, others);
  const lines = [main, ...others].flatMap((o) => o.items.map((i) => ({ ...i, from: o.number })));
  const moved = change.delivery
    ? await plan(joined, lines, change.delivery)
    : null;
  if (moved && !moved.ok) return moved;
  const to = moved?.to ?? null;
  const sums: DeliverySums = !moved
    ? { shipping: joined.shipping, due: joined.dueOnDelivery, refund: joined.refundDue, total: joined.total }
    : moved.charge && change.fee === "charge"
      ? moved.charge
      : moved.keep;

  const card = main.payment === "card";
  const paid = card ? cardPaid({ total: sums.total, dueOnDelivery: sums.due, refundDue: sums.refund }) : 0;
  // The rule everything here stands on: every payment by card stays, to the cent. Never saved when it would not.
  if (card && paid !== [main, ...others].reduce((n, o) => n + paidByCard(o), 0)) return fail("Сметката на платеното не излиза, затова нищо не е сменено. Обади се на поддръжката.");

  const after: ChangeReview["after"] = {
    number: main.number,
    name: main.name,
    phone: joined.phone,
    email: joined.email.trim(),
    place: fullPlaceOf(to ?? main),
    pickup: (to ?? main).delivery === "store",
    lines: lines.map((l) => ({ name: lineName(l.name, l.color), qty: l.qty, sum: l.price * l.qty, from: l.from })),
    subtotal: joined.subtotal,
    discount: joined.discount,
    pointsUsed: joined.pointsUsed,
    shipping: sums.shipping,
    total: sums.total,
    paid,
    collect: card ? sums.due : sums.total,
    refund: sums.refund,
    shipOn: joined.shipOn,
  };
  const before = [main, ...others].map((o) => ({ number: o.number, place: fullPlaceOf(o), shipping: o.shipping, total: o.total, paid: paidByCard(o), collect: toCollect(o) }));
  const parcel = to && main.trackingNumber ? { number: main.trackingNumber, courier: courierName(main.courier) ?? "куриера" } : null;
  const review: ChangeReview = {
    seen: createHash("sha1")
      .update(JSON.stringify([before, after, to, parcel]))
      .digest("hex"),
    card,
    ask: moved?.charge ? { now: moved.keep.shipping, price: moved.price, keep: moved.keep, charge: moved.charge } : null,
    shopPays: moved && card && !moved.charge ? Math.max(0, moved.price - moved.keep.shipping) : 0,
    before,
    after,
    parcel,
  };
  return { ok: true as const, main, others, joined, to, sums, review };
}

export type ReviewResult = Failure | { ok: true; review: ChangeReview };

/** What the change would do, before it is made. */
export async function reviewOrderChange(mainId: number, change: OrderChange): Promise<ReviewResult> {
  const w = await workOut(mainId, change);
  return w.ok ? { ok: true, review: w.review } : w;
}

/**
 * Saves the change the admin has looked over (`seen` of its review), all of it or nothing. A parcel already announced
 * to the old courier is cancelled there first; when the courier refuses (it has the parcel already), nothing changes.
 */
export async function saveOrderChange(mainId: number, change: OrderChange, seen: string): Promise<Failure | { ok: true; merged: string[]; moved: boolean }> {
  const w = await workOut(mainId, change);
  if (!w.ok) return w;
  const { main, others, joined, to, sums } = w;
  if (w.review.ask && !change.fee) return { ok: false, error: "Избери дали цената на доставката остава същата за клиента." };
  if (w.review.seen !== seen) return { ok: false, error: "Междувременно нещо в поръчките се промени. Нищо не е записано: виж прегледа отново." };

  if (to && main.trackingNumber && canCancelParcel(main.courier)) {
    try {
      await cancelParcelAt[main.courier](main.id);
    } catch (e) {
      const known = e instanceof EcontError || e instanceof BoxNowError;
      if (!known) console.error("Cancelling the parcel failed", main.number, e);
      return { ok: false, error: `Пратка ${main.trackingNumber} не можа да се анулира, затова нищо не е сменено: ${known ? e.message : "куриерът не отговаря."}` };
    }
  }

  const when = formatTimestamp(new Date());
  let note = main.note;
  for (const o of others) {
    note = addNote(note, `Поръчка ${o.number} е обединена с тази на ${when}.`);
    if (o.note?.trim()) note = addNote(note, `Бележка към ${o.number}: ${o.note.trim()}`);
  }
  const parcel = w.review.parcel ? ` Пратка ${w.review.parcel.number} е анулирана.` : "";
  const owed = sums.due > 0 ? ` Доплаща се ${formatPrice(sums.due)} ${dueWhere((to ?? main).delivery)}.` : "";
  if (to) note = addNote(note, `Доставката е сменена на ${when}: ${placeOf(main)} → ${placeOf(to)}.${owed}${parcel}`);

  // Each order only while it is as it was read; otherwise everything here is undone.
  const asRead = (o: Order) => and(eq(orders.id, o.id), eq(orders.status, o.status), eq(orders.total, o.total), eq(orders.payment, o.payment), isNull(orders.refundedAt), isNull(orders.trackingNumber));
  const done = await inOneGo(async (tx) => {
    for (const o of others) {
      const left = await tx.update(orders).set({ status: "merged", mergedIntoId: main.id }).where(asRead(o)).returning({ id: orders.id });
      if (left.length === 0) throw new ChangeError(JUST_CHANGED);
      await tx.update(orderItems).set({ orderId: main.id, mergedFromId: o.id }).where(eq(orderItems.orderId, o.id));
    }
    const { subtotal, discount, pointsUsed, userId, email, phone, pushSubscriptionId, goodsDue, adminNote, shipOn } = joined;
    // The customer agreed to pay the new delivery: it is not the shop's any more.
    const shopPaysShipping = main.shopPaysShipping && !(w.review.ask && change.fee === "charge");
    const kept = await tx
      .update(orders)
      .set({ ...to, subtotal, discount, pointsUsed, userId, email, phone, pushSubscriptionId, shipping: sums.shipping, shopPaysShipping, dueOnDelivery: sums.due, refundDue: sums.refund, goodsDue, total: sums.total, adminNote, shipOn, note })
      .where(asRead(main))
      .returning({ id: orders.id });
    if (kept.length === 0) throw new ChangeError(JUST_CHANGED);
    return main.number;
  });
  if (!done.ok) return { ok: false, error: `${done.error}${parcel}` };
  return { ok: true, merged: others.map((o) => o.number), moved: to != null };
}

// ── Taken apart again ─────────────────────────────────────────────────────

/** Why the orders put into this one cannot be taken out again, or null when they can. */
export function separateBlocker(main: Order): string | null {
  if (!isOpen(main)) return "Поръчките се разделят само докато не са изпратени.";
  if (main.trackingNumber) return "За да ги разделиш, първо анулирай товарителницата.";
  if (main.refundedAt) return "Парите за поръчката са върнати.";
  return null;
}

/** Undoes a merge: the other order is again on its own, with its products, sums, payment and its own delivery. */
export async function separateOrder(mainId: number, otherId: number): Promise<MergeResult> {
  return inOneGo(async (tx) => {
    const [main] = await tx.select().from(orders).where(eq(orders.id, mainId)).limit(1);
    const [other] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.id, otherId), eq(orders.mergedIntoId, mainId)))
      .limit(1);
    if (!main || !other) throw new ChangeError("Поръчката не е намерена.");
    const blocker = separateBlocker(main);
    if (blocker) throw new ChangeError(blocker);
    // A cancelled order opened again, whose refund had gone through for this one only.
    if (other.refundedAt) throw new ChangeError(`Парите за ${other.number} вече са върнати.`);
    const lines = await tx.select().from(orderItems).where(eq(orderItems.orderId, main.id));
    const its = lines.filter((l) => l.mergedFromId === other.id);
    // With cash on delivery, products can be moved or taken out after the orders were put together.
    if (its.length === 0) throw new ChangeError(`Продуктите от ${other.number} вече не са в тази поръчка.`);
    if (its.length === lines.length) throw new ChangeError("В тази поръчка няма да остане нищо.");

    const goods = its.reduce((sum, l) => sum + l.price * l.qty, 0);
    // What was paid by card for it was paid for exactly these goods.
    if (other.payment === "card" && goods !== other.subtotal) throw new ChangeError(`Продуктите от ${other.number} са променени, след като поръчките бяха събрани. Вече не могат да се разделят сами.`);
    if (main.discount < other.discount) throw new ChangeError("Отстъпката с точки е променена, след като поръчките бяха събрани. Вече не могат да се разделят сами.");
    await tx.update(orderItems).set({ orderId: other.id, mergedFromId: null }).where(and(eq(orderItems.orderId, main.id), eq(orderItems.mergedFromId, other.id)));
    await tx
      .update(orders)
      .set({ status: main.status, mergedIntoId: null, subtotal: goods, total: Math.max(0, goods + other.shipping - other.discount) })
      .where(eq(orders.id, other.id));

    const subtotal = main.subtotal - goods;
    const discount = main.discount - other.discount;
    const shipping = main.payment === "card" ? main.shipping - paidShipping(other) : main.shipping;
    const left = settle(shippingDue(main), main.goodsDue - other.goodsDue);
    const updated = await tx
      .update(orders)
      .set({
        subtotal,
        discount,
        pointsUsed: main.pointsUsed - other.pointsUsed,
        shipping,
        ...left,
        total: Math.max(0, subtotal + shipping - discount),
        note: addNote(main.note, `Поръчка ${other.number} е отделена обратно на ${formatTimestamp(new Date())}.`),
      })
      .where(and(eq(orders.id, main.id), eq(orders.status, main.status), eq(orders.total, main.total), isNull(orders.trackingNumber)))
      .returning({ id: orders.id });
    if (updated.length === 0) throw new ChangeError(JUST_CHANGED);
    return other.number;
  });
}
