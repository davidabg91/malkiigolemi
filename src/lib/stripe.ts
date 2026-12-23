import "server-only";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { after } from "next/server";
import Stripe from "stripe";
import { db } from "@/db";
import { orders, type Order } from "@/db/schema";
import { sendPurchase } from "./meta-capi";
import { sendOrderPlaced } from "./order-mail";
import { site } from "./site";
import { lineName } from "./product-colors";

/**
 * Card payments go through Stripe Checkout: the customer pays on Stripe's page (3D Secure, Apple Pay,
 * Google Pay) and comes back to the order page. STRIPE_SECRET_KEY turns it on; STRIPE_WEBHOOK_SECRET lets
 * /api/stripe/webhook confirm payments. Without the key, card orders are taken unpaid as before.
 */
export const stripeConfigured = () => Boolean(process.env.STRIPE_SECRET_KEY);

let client: Stripe | undefined;
export function stripe() {
  client ??= new Stripe(process.env.STRIPE_SECRET_KEY!);
  return client;
}

/** Copies the payment's details into the admin's payment history. Imported late: the ledger needs this file. */
const syncLedger = () => import("./stripe-ledger").then((m) => m.syncStripePayments());

/** The first payment page stays open this long; then the customer gets an e-mail with a link (lib/card-orders.ts). */
export const PAY_WITHIN_MINUTES = 60;
/** An order still unpaid this long after it was placed is cancelled. */
export const PAY_DEADLINE_HOURS = 24;

/** Whether this order still waits for its card payment. */
export const awaitsCardPayment = (o: Pick<Order, "payment" | "paidAt" | "status">) =>
  stripeConfigured() && o.payment === "card" && !o.paidAt && o.status !== "cancelled";

/** An order nobody has paid and the shop has not touched: shown as "Чака плащане", apart from the new ones. */
export const isAwaitingPayment = (o: Pick<Order, "payment" | "paidAt" | "status">) => o.status === "new" && awaitsCardPayment(o);
/** The same, for a query. */
export const awaitingPaymentSql = () => (stripeConfigured() ? sql`(${orders.status} = 'new' and ${orders.payment} = 'card' and ${orders.paidAt} is null)` : sql`(0 = 1)`);
/** The status as it is shown (see orderStatusLabel): "awaiting" stands for an order that is not paid yet. */
export const shownStatus = (o: Pick<Order, "payment" | "paidAt" | "status">) => (isAwaitingPayment(o) ? "awaiting" : o.status);

/**
 * Opens a Stripe Checkout page for an unpaid card order and returns its address. `last` is the page opened when
 * the first one ran out: it stays until the order's deadline, and when it runs out too the order is cancelled.
 * A page the customer opens after that keeps the mark.
 */
export async function createCheckout(orderId: number, opts: { last?: boolean } = {}): Promise<string> {
  const order = await db.query.orders.findFirst({ where: eq(orders.id, orderId), with: { items: true } });
  if (!order || !awaitsCardPayment(order)) throw new Error("Поръчката не чака плащане с карта.");
  const before = order.stripeSessionId;
  const last = opts.last ?? (before ? (await stripe().checkout.sessions.retrieve(before).catch(() => null))?.metadata?.last === "1" : false);
  const now = Math.floor(Date.now() / 1000);
  // Stripe keeps a page open between 30 minutes and 24 hours.
  const deadline = Math.floor(order.createdAt.getTime() / 1000) + PAY_DEADLINE_HOURS * 3600;
  const expiresAt = last ? Math.min(Math.max(deadline, now + 31 * 60), now + 24 * 3600 - 300) : now + PAY_WITHIN_MINUTES * 60;

  // Loyalty discounts cannot be a negative line, so a discounted order is charged as one line with its total.
  const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] =
    order.discount > 0
      ? [{ quantity: 1, price_data: { currency: "eur", unit_amount: order.total, product_data: { name: `Поръчка ${order.number}` } } }]
      : [
          ...order.items.map((i) => ({ quantity: i.qty, price_data: { currency: "eur", unit_amount: i.price, product_data: { name: lineName(i.name, i.color).slice(0, 250) } } })),
          ...(order.shipping > 0
            ? [{ quantity: 1, price_data: { currency: "eur", unit_amount: order.shipping, product_data: { name: "Доставка" } } }]
            : []),
        ];
  const metadata = { orderId: String(order.id), number: order.number, ...(last ? { last: "1" } : {}) };

  const session = await stripe().checkout.sessions.create({
    mode: "payment",
    line_items: lineItems,
    customer_email: order.email,
    client_reference_id: order.number,
    locale: "bg",
    expires_at: expiresAt,
    metadata,
    payment_intent_data: { description: `Поръчка ${order.number}`, metadata },
    success_url: `${site.url}/porachka/${order.number}?plashtane=uspeshno`,
    cancel_url: `${site.url}/porachka/${order.number}?plashtane=otkaz`,
  });

  // Only while the order still waits for its card: it may have been paid, cancelled or changed to cash meanwhile.
  // The page opened by the webhook (`last`) also gives way to one the customer has just opened.
  const saved = await db
    .update(orders)
    .set({ stripeSessionId: session.id })
    .where(
      and(
        eq(orders.id, order.id),
        eq(orders.payment, "card"),
        isNull(orders.paidAt),
        ne(orders.status, "cancelled"),
        opts.last && before ? eq(orders.stripeSessionId, before) : undefined,
      ),
    )
    .returning({ id: orders.id });
  if (!saved.length) {
    await stripe().checkout.sessions.expire(session.id).catch(() => {});
    throw new Error("Поръчката вече не чака плащане с карта.");
  }
  // Paying twice for one order must not be possible: close the page opened before this one. After the new one is
  // saved, so that Stripe's word about the closed page is not taken for the order running out of time.
  if (before) await stripe().checkout.sessions.expire(before).catch(() => {});
  if (!session.url) throw new Error("Stripe не върна адрес за плащане.");
  return session.url;
}

/**
 * Marks the order paid once Stripe says so. Safe to call more than once (webhook, return to the order
 * page): only the first call records it and sends the "order received" e-mails.
 */
export async function recordPayment(session: Stripe.Checkout.Session) {
  if (session.payment_status !== "paid") return false;
  const orderId = Number(session.metadata?.orderId);
  if (!Number.isInteger(orderId)) return false;
  const intent = typeof session.payment_intent === "string" ? session.payment_intent : (session.payment_intent?.id ?? null);
  const updated = await db
    .update(orders)
    .set({ paidAt: new Date(), stripePaymentIntent: intent })
    .where(and(eq(orders.id, orderId), isNull(orders.paidAt)))
    .returning({ id: orders.id, status: orders.status });
  if (updated[0]?.status === "cancelled") {
    // Paid in the moment the order was being cancelled: nothing will be sent, so the money goes back.
    after(() => refundOrder(orderId));
  } else if (updated.length) {
    after(() => sendOrderPlaced(orderId));
    after(syncLedger);
    after(() => sendPurchase(orderId));
  }
  return true;
}

/** Asks Stripe about the order's open payment page, for when the customer is back before the webhook. */
export async function syncPayment(order: Pick<Order, "stripeSessionId" | "payment" | "paidAt" | "status">) {
  if (!awaitsCardPayment(order) || !order.stripeSessionId) return false;
  const session = await stripe().checkout.sessions.retrieve(order.stripeSessionId).catch(() => null);
  return session ? recordPayment(session) : false;
}

/** Closes the payment page of an order that was cancelled, so that it cannot be paid any more. */
export async function closeCheckout(orderId: number) {
  if (!stripeConfigured()) return;
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (order?.stripeSessionId && order.payment === "card" && !order.paidAt) await stripe().checkout.sessions.expire(order.stripeSessionId).catch(() => {});
}

/**
 * Gives a cancelled card order its money back, in full: its own payment and the payments of the orders that were
 * put into it (lib/order-changes.ts). Returns false when any of it could not be done.
 */
export async function refundOrder(orderId: number) {
  if (!stripeConfigured()) return true;
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  // Money goes back only for a cancelled order. One that was put into another order is never given back by itself.
  if (order?.status !== "cancelled") return true;
  const merged = await db.select().from(orders).where(eq(orders.mergedIntoId, order.id));
  // The order itself last: once it is marked as refunded, the shop and the customer read that all the money is back.
  for (const o of [...merged, order]) {
    if (!o.paidAt || o.refundedAt || !o.stripePaymentIntent) continue;
    try {
      await stripe().refunds.create({ payment_intent: o.stripePaymentIntent }, { idempotencyKey: `refund-order-${o.id}` });
      await db.update(orders).set({ refundedAt: new Date() }).where(eq(orders.id, o.id));
      after(syncLedger);
    } catch (e) {
      console.error("Stripe refund failed", o.number, e);
      return false;
    }
  }
  return true;
}

/** The payment in the Stripe dashboard, for the admin. */
export const stripePaymentUrl = (intent: string) => `https://dashboard.stripe.com/payments/${encodeURIComponent(intent)}`;
