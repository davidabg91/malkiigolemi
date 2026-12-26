import "server-only";
import { and, desc, eq, gt, inArray, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { orderEvents, orders } from "@/db/schema";
import { dayAndTime } from "./format";

type EventType = (typeof orderEvents.type.enumValues)[number];

/** Writes down what happened with an order that waits for its card payment. Never throws: it is only for the admin to read. */
export async function noteOrderEvent(orderId: number, type: EventType) {
  await db
    .insert(orderEvents)
    .values({ orderId, type })
    .catch((e) => console.error("Order event not saved", orderId, type, e));
}

/** Where the customer came from to the order's page: the link in our e-mail, Stripe's payment page, or anywhere else. */
export const VISIT_FROM = { imeil: "visit_mail", stripe: "visit_stripe", drugo: "visit" } as const;
export type VisitFrom = keyof typeof VISIT_FROM;

/** The same page opened again and again within this time is one visit. */
const SAME_VISIT_MINUTES = 10;

/** Writes it down unless the same was written a moment ago. */
async function noteOnce(orderId: number, type: EventType, within = SAME_VISIT_MINUTES) {
  const [recent] = await db
    .select({ id: orderEvents.id })
    .from(orderEvents)
    .where(and(eq(orderEvents.orderId, orderId), eq(orderEvents.type, type), gt(orderEvents.createdAt, new Date(Date.now() - within * 60_000))))
    .limit(1);
  if (!recent) await db.insert(orderEvents).values({ orderId, type });
}

/** The customer opened the page of their order. Written down only while it is (or was left) unpaid by card. */
export async function noteOrderVisit(number: string, from: VisitFrom) {
  const [order] = await db.select({ id: orders.id, payment: orders.payment, paidAt: orders.paidAt, status: orders.status }).from(orders).where(eq(orders.number, number)).limit(1);
  if (!order || order.payment !== "card" || order.paidAt || (order.status !== "new" && order.status !== "cancelled")) return;
  await noteOnce(order.id, VISIT_FROM[from]);
}

/** The panel for paying by card was opened on the order's page, or did not load there. Never throws. */
export async function notePayPanel(orderId: number, type: "pay_open" | "pay_failed") {
  await noteOnce(orderId, type).catch((e) => console.error("Order event not saved", orderId, type, e));
}

/** That the customer was called: when last (in milliseconds, and in words) and how many times. */
export type Called = { at: number; text: string; times: number };

/** Pressing the number again within this time is the same call: the first press only opened the phone's dial screen. */
const SAME_CALL_MINUTES = 1;

/** The calls to the customers of these orders. An order counts the calls about those that were put into it as well. */
export async function callsAbout(orderIds: number[]): Promise<Map<number, Called>> {
  if (!orderIds.length) return new Map();
  const shown = sql<number>`coalesce(${orders.mergedIntoId}, ${orders.id})`;
  const rows = await db
    .select({ id: shown, at: sql<number>`max(${orderEvents.createdAt})`, times: sql<number>`count(*)` })
    .from(orderEvents)
    .innerJoin(orders, eq(orders.id, orderEvents.orderId))
    .where(and(eq(orderEvents.type, "called"), or(inArray(orders.id, orderIds), inArray(orders.mergedIntoId, orderIds))))
    .groupBy(shown);
  const now = new Date();
  return new Map(
    rows.map((r) => {
      const at = Number(r.at) * 1000;
      return [Number(r.id), { at, text: dayAndTime(new Date(at), now), times: Number(r.times) }];
    }),
  );
}

/** An admin pressed the customer's number. Null when there is no such order. */
export async function noteCall(orderId: number): Promise<Called | null> {
  const [order] = await db.select({ id: orders.id }).from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order) return null;
  await noteOnce(order.id, "called", SAME_CALL_MINUTES);
  return (await callsAbout([order.id])).get(order.id) ?? null;
}

/** The number was pressed by mistake: takes back the last call. */
export async function forgetLastCall(orderId: number) {
  const [last] = await db
    .select({ id: orderEvents.id })
    .from(orderEvents)
    .innerJoin(orders, eq(orders.id, orderEvents.orderId))
    .where(and(eq(orderEvents.type, "called"), or(eq(orders.id, orderId), eq(orders.mergedIntoId, orderId))))
    .orderBy(desc(orderEvents.createdAt), desc(orderEvents.id))
    .limit(1);
  if (last) await db.delete(orderEvents).where(eq(orderEvents.id, last.id));
}

/** Visits are kept this long, as the privacy page says. */
export const VISIT_KEEP_DAYS = 90;

export async function pruneOrderVisits() {
  await db.delete(orderEvents).where(and(inArray(orderEvents.type, [...Object.values(VISIT_FROM), "pay_open", "pay_failed"]), lt(orderEvents.createdAt, new Date(Date.now() - VISIT_KEEP_DAYS * 86_400_000))));
}
