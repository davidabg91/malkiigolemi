import "server-only";
import { and, eq, gt, isNull, lt } from "drizzle-orm";
import type Stripe from "stripe";
import { db } from "@/db";
import { orders, type Order } from "@/db/schema";
import { sendOrderAwaiting } from "./order-mail";
import { changeOrderStatus } from "./order-status";
import { awaitingPaymentSql, awaitsCardPayment, createCheckout, isAwaitingPayment, PAY_DEADLINE_HOURS, recordPayment, stripe, stripeConfigured } from "./stripe";

/**
 * What happens to a card order nobody pays. It is kept (the shop has the customer's name and phone) but stays apart
 * from the new orders. After an hour the customer gets one e-mail with a link to the order's page, where it can be
 * paid by card or changed to paying on delivery; a day after it was placed the order is cancelled. Stripe keeps the
 * time: each payment page has an end, and Stripe reports it (checkout.session.expired).
 */

const cancelUnpaid = (id: number) => changeOrderStatus(id, "cancelled", { allowedFrom: ["new"], note: "Отказана автоматично: плащането с карта не беше завършено." });

/** A payment page ran out. Throws when Stripe cannot open the next one, so that it reports again later. */
export async function checkoutExpired(session: Stripe.Checkout.Session) {
  const orderId = Number(session.metadata?.orderId);
  if (!Number.isInteger(orderId)) return;
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  // A newer payment page may be open for the same order; only the latest one counts.
  if (!order || !isAwaitingPayment(order) || order.stripeSessionId !== session.id) return;
  if (session.metadata?.last !== "1") {
    await createCheckout(order.id, { last: true });
    await sendOrderAwaiting(order.id);
    return;
  }
  await cancelUnpaid(order.id);
}

type Move = { to: Pick<Order, "delivery" | "courier" | "officeCode" | "officeName" | "city" | "address">; note: string };

/**
 * Changes an unpaid card order to paying on delivery, at that delivery price; with `move` also to another courier or
 * place. False when it cannot be done: it has
 * been paid or changed meanwhile, or Stripe did not confirm that its payment page is closed.
 */
export async function switchToCash(order: Order, shipping: number, move?: Move): Promise<boolean> {
  const sessionId = order.stripeSessionId;
  // First the order, then the page: otherwise Stripe's word about the closed page could come while it is still by card.
  const changed = await db
    .update(orders)
    .set({ payment: "cod", shipping, total: Math.max(0, order.subtotal + shipping - order.discount), stripeSessionId: null, ...(move && { ...move.to, note: move.note }) })
    .where(and(eq(orders.id, order.id), awaitingPaymentSql(), sessionId ? eq(orders.stripeSessionId, sessionId) : isNull(orders.stripeSessionId)))
    .returning({ id: orders.id });
  if (!changed.length) return false;
  if (!sessionId) return true;
  try {
    await stripe().checkout.sessions.expire(sessionId);
    return true;
  } catch {
    // Stripe refuses to close a page that has run out already (fine) or that has just been paid.
    const session = await stripe().checkout.sessions.retrieve(sessionId).catch(() => null);
    if (session?.status === "expired") return true;
    const { payment, total, delivery, courier, officeCode, officeName, city, address, note } = order;
    await db
      .update(orders)
      .set({ payment, shipping: order.shipping, total, stripeSessionId: sessionId, ...(move && { delivery, courier, officeCode, officeName, city, address, note }) })
      .where(eq(orders.id, order.id));
    if (session) await recordPayment(session);
    return false;
  }
}

type Held = { ok: true; reopen: () => Promise<void> } | { ok: false; error: string };

/**
 * Before the shop changes the sum of an order that is not paid yet: closes its payment page, so that the old sum cannot
 * be paid any more. `reopen` opens a new one for the sum the order has then; it is to be called whether or not the change
 * went through, as Stripe also keeps the time of the unpaid order (see checkoutExpired). Refuses when the order turns out
 * to be paid, or when Stripe does not confirm that the page is closed.
 */
export async function holdPayment(order: Order): Promise<Held> {
  const sessionId = order.stripeSessionId;
  if (!awaitsCardPayment(order) || !sessionId) return { ok: true, reopen: async () => {} };
  const later = { ok: false, error: "Stripe не отговаря и не може да се затвори плащането за старата сума. Нищо не е сменено. Опитай пак след малко." } as const;
  const paidNow = { ok: false, error: "Клиентът току-що плати с карта или плащането му се обработва. Нищо не е сменено. Обнови страницата след малко." } as const;
  const session = await stripe().checkout.sessions.retrieve(sessionId).catch(() => null);
  if (!session) return later;
  if ((await recordPayment(session)) || session.status === "complete") return paidNow;

  // First the order lets go of the page, then the page is closed: Stripe's word about it is then nobody's any more.
  const mine = and(eq(orders.id, order.id), eq(orders.payment, "card"), isNull(orders.paidAt));
  const freed = await db
    .update(orders)
    .set({ stripeSessionId: null })
    .where(and(mine, eq(orders.stripeSessionId, sessionId)))
    .returning({ id: orders.id });
  if (!freed.length) return { ok: false, error: "Клиентът в момента отваря плащането. Нищо не е сменено. Опитай пак." };
  if (session.status === "open") {
    try {
      await stripe().checkout.sessions.expire(sessionId);
    } catch {
      const now = await stripe().checkout.sessions.retrieve(sessionId).catch(() => null);
      if (now?.status !== "expired") {
        await db
          .update(orders)
          .set({ stripeSessionId: sessionId })
          .where(and(mine, isNull(orders.stripeSessionId)));
        return now && ((await recordPayment(now)) || now.status === "complete") ? paidNow : later;
      }
    }
  }
  const last = session.metadata?.last === "1";
  return {
    ok: true,
    // Without a page the customer still pays from the order's own page, which opens one.
    reopen: async () => {
      const [now] = await db.select({ page: orders.stripeSessionId }).from(orders).where(eq(orders.id, order.id)).limit(1);
      if (!now?.page) await createCheckout(order.id, { last }).catch((e) => console.error("New payment page not opened", order.number, e));
    },
  };
}

/** Once a day: unpaid card orders past their deadline that Stripe has said nothing about. Older than a week is left alone. */
export async function settleForgottenCardOrders() {
  if (!stripeConfigured()) return;
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);
  const list = await db
    .select()
    .from(orders)
    .where(and(awaitingPaymentSql(), lt(orders.createdAt, hoursAgo(PAY_DEADLINE_HOURS + 2)), gt(orders.createdAt, hoursAgo(7 * 24))));
  for (const order of list) {
    if (order.stripeSessionId) {
      const session = await stripe().checkout.sessions.retrieve(order.stripeSessionId).catch(() => null);
      // Not known, or still open: left for tomorrow.
      if (!session || session.status === "open") continue;
      if (session.status === "complete") {
        await recordPayment(session);
        continue;
      }
    }
    await cancelUnpaid(order.id);
  }
}
