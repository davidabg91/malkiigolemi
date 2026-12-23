import "server-only";
import { and, eq, gt, inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import { orderEvents, orders } from "@/db/schema";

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
async function noteOnce(orderId: number, type: EventType) {
  const [recent] = await db
    .select({ id: orderEvents.id })
    .from(orderEvents)
    .where(and(eq(orderEvents.orderId, orderId), eq(orderEvents.type, type), gt(orderEvents.createdAt, new Date(Date.now() - SAME_VISIT_MINUTES * 60_000))))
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

/** Visits are kept this long, as the privacy page says. */
export const VISIT_KEEP_DAYS = 90;

export async function pruneOrderVisits() {
  await db.delete(orderEvents).where(and(inArray(orderEvents.type, [...Object.values(VISIT_FROM), "pay_open", "pay_failed"]), lt(orderEvents.createdAt, new Date(Date.now() - VISIT_KEEP_DAYS * 86_400_000))));
}
