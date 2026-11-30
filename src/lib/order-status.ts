import "server-only";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { orderItems, orders, type OrderStatus } from "@/db/schema";
import { syncOrderPoints } from "./loyalty";
import { sendOrderStatus } from "./order-mail";
import { notifyOrderStatus } from "./push";
import { refundOrder } from "./stripe";
import { moveStock } from "./stock";
import { notifyRestocked } from "./stock-alerts";

/**
 * The one place an order's status changes, for the admin (one or many orders) and for a customer cancelling.
 * In a single transaction it:
 * - changes the status only if it is still `from` (or any of `allowedFrom`), so two clicks cannot both apply;
 * - returns goods to stock when an order is cancelled, and takes them again if it is re-opened;
 * - keeps loyalty points in step (earned on delivery, used points returned on cancel).
 * Afterwards, anyone waiting for a product that came back in stock is told, and the customer hears about the new
 * status by e-mail and by a notification on the phone.
 */
export async function changeOrderStatus(
  orderId: number,
  to: OrderStatus,
  opts: { allowedFrom?: OrderStatus[]; note?: string } = {},
): Promise<"changed" | "unchanged" | "blocked"> {
  const restocked: number[] = [];
  const result = await db.transaction(async (tx) => {
    const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!order) return "blocked" as const;
    if (order.status === to) return "unchanged" as const;
    if (opts.allowedFrom && !opts.allowedFrom.includes(order.status)) return "blocked" as const;

    const changed = await tx
      .update(orders)
      .set({ status: to, ...(opts.note ? { note: order.note ? `${order.note}\n${opts.note}` : opts.note } : {}) })
      .where(and(eq(orders.id, order.id), eq(orders.status, order.status)))
      .returning({ id: orders.id });
    if (changed.length === 0) return "blocked" as const;
    // A pickup order now waits in the shop ("Чака в магазина"): its waiting time counts from here, and its goods are
    // there, so pieces nobody marked as ordered were on the shelf and need no ordering ("Колко да се поръча").
    if (to === "shipped" && order.delivery === "store") {
      const now = new Date();
      if (!order.readyAt) await tx.update(orders).set({ readyAt: now }).where(eq(orders.id, order.id));
      await tx
        .update(orderItems)
        .set({ arrivedAt: now })
        .where(and(eq(orderItems.orderId, order.id), isNull(orderItems.arrivedAt)));
    }

    const sign = to === "cancelled" ? 1 : order.status === "cancelled" ? -1 : 0;
    if (sign !== 0) {
      const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, order.id));
      for (const i of items) {
        if (i.productId == null) continue;
        const total = await moveStock(tx, i.productId, sign * i.qty, i.color);
        if (sign > 0 && total === i.qty) restocked.push(i.productId);
      }
    }
    await syncOrderPoints(tx, order.id);
    return "changed" as const;
  });
  if (restocked.length) await notifyRestocked(restocked);
  // The customer's phone hears about every step, when notifications are on there.
  if (result === "changed") await notifyOrderStatus(orderId);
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
