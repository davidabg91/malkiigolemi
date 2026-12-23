import "server-only";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { orderEvents, orderItems, orders, type OrderStatus } from "@/db/schema";
import { syncOrderPoints } from "./loyalty";
import { sendOrderStatus } from "./order-mail";
import { notifyOrderStatus } from "./push";
import { releaseOrder, retakeOrder, stockMoved } from "./stock";
import { closeCheckout, refundOrder } from "./stripe";

/**
 * The one place an order's status changes, for the admin (one or many orders) and for a customer cancelling.
 * In a single transaction it:
 * - changes the status only if it is still `from` (or any of `allowedFrom`), so two clicks cannot both apply;
 * - gives the goods of a cancelled order back to the site's count, and takes them again when it is reopened;
 * - keeps loyalty points in step (earned on delivery, used points returned on cancel);
 * - writes down when it was cancelled and that it had been sent, for deleting old cancelled orders (lib/cancelled-orders.ts).
 * Afterwards the customer hears about the new status by e-mail and by a notification on the phone.
 */
export async function changeOrderStatus(
  orderId: number,
  to: OrderStatus,
  opts: { allowedFrom?: OrderStatus[]; note?: string } = {},
): Promise<"changed" | "unchanged" | "blocked"> {
  let counted = false;
  const result = await db.transaction(async (tx) => {
    const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    // An order put into another one goes where that one goes; it has no status of its own to change.
    if (!order || order.status === "merged") return "blocked" as const;
    if (order.status === to) return "unchanged" as const;
    if (opts.allowedFrom && !opts.allowedFrom.includes(order.status)) return "blocked" as const;

    const changed = await tx
      .update(orders)
      .set({ status: to, ...(opts.note ? { note: order.note ? `${order.note}\n${opts.note}` : opts.note } : {}) })
      .where(and(eq(orders.id, order.id), eq(orders.status, order.status)))
      .returning({ id: orders.id });
    if (changed.length === 0) return "blocked" as const;
    // A pickup order now waits in the shop ("Чака в магазина"): its waiting time counts from here, and all its goods
    // are there.
    if (to === "shipped" && order.delivery === "store") {
      const now = new Date();
      if (!order.readyAt) await tx.update(orders).set({ readyAt: now }).where(eq(orders.id, order.id));
      await tx
        .update(orderItems)
        .set({ arrivedAt: now })
        .where(and(eq(orderItems.orderId, order.id), isNull(orderItems.arrivedAt)));
    }

    // For the shop's own place "shipped" means that the order waits there, not that the customer has it.
    const wasSent = order.status === "delivered" || (order.status === "shipped" && order.delivery !== "store");
    if (wasSent) await tx.insert(orderEvents).values({ orderId: order.id, type: "sent" });
    if (to === "cancelled") await tx.insert(orderEvents).values({ orderId: order.id, type: "cancelled" });

    // Only the one change that got through comes here, so the pieces go back once.
    if (to === "cancelled") counted = await releaseOrder(tx, order.id);
    else if (order.status === "cancelled") counted = await retakeOrder(tx, order.id);
    await syncOrderPoints(tx, order.id);
    return "changed" as const;
  });
  if (counted) stockMoved();
  // The customer's phone hears about every step, when notifications are on there.
  if (result === "changed") await notifyOrderStatus(orderId);
  if (result === "changed" && to === "cancelled") await closeCheckout(orderId);
  // A cancelled order paid by card gets its money back; if Stripe refuses, the admin sees a note to do it by hand.
  if (result === "changed" && to === "cancelled" && !(await refundOrder(orderId))) {
    await db
      .update(orders)
      .set({ note: sql`trim(coalesce(${orders.note}, '') || char(10) || 'Връщането на сумата в Stripe не успя — направи го ръчно от Stripe.')` })
      .where(eq(orders.id, orderId));
  }
  // After the refund, so the e-mail about a cancelled order can say whether the money has gone back.
  if (result === "changed") await sendOrderStatus(orderId);
  return result;
}

export async function changeOrdersStatus(ids: number[], to: OrderStatus) {
  const existing = await db.select({ id: orders.id }).from(orders).where(inArray(orders.id, ids));
  let changed = 0;
  for (const { id } of existing) {
    if ((await changeOrderStatus(id, to)) === "changed") changed += 1;
  }
  return changed;
}
