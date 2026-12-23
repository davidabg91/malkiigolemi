import "server-only";
import { and, asc, desc, eq, inArray, not, sql } from "drizzle-orm";
import { db } from "@/db";
import { fbClaims, fbMessages, loyaltyLedger, orderEvents, orderItems, orders } from "@/db/schema";

/**
 * Cancelled orders are kept this long, counted from the day they were cancelled, and then deleted with everything about
 * the customer in them. The privacy page says so.
 */
export const CANCELLED_KEEP_DAYS = 90;
const DAY = 86_400_000;

/** So that a mistake here can never empty the shop in one night; what is left goes on the next days. */
const PER_RUN = 200;

/**
 * An order the shop has to be able to show later, for its books or in a dispute: money came in for it (also when it
 * went back), it was sent, or the customer withdrew from it. The same counts for the orders put into it, as they go
 * together. "sent" is written by changeOrderStatus, for parcels without a tracking number on the site.
 */
const mustStay = sql`exists (
  select 1 from orders f
  where (f.id = ${orders.id} or f.merged_into_id = ${orders.id}) and (
    f.paid_at is not null or f.refunded_at is not null or f.stripe_payment_intent is not null
    or f.tracking_number is not null
    or exists (select 1 from order_events e where e.order_id = f.id and e.type = 'sent')
    or exists (select 1 from loyalty_ledger l where l.order_id = f.id and l.kind = 'earn')
    or exists (select 1 from withdrawals w where w.order_id = f.id or upper(trim(w.order_number)) = upper(f.number))
  )
)`;

/** The last time it was cancelled, in seconds: one opened again and cancelled again starts from the beginning. */
const cancelledAt = sql`(select max(e.created_at) from order_events e where e.order_id = ${orders.id} and e.type = 'cancelled')`;

/** Once a day (api/cron/econt): deletes the orders cancelled long ago that were never paid or sent. Returns how many. */
export async function deleteOldCancelledOrders(now = new Date()): Promise<number> {
  const seconds = (ms: number) => Math.floor(ms / 1000);
  // Cancelled before the site wrote down when: their time begins now.
  await db.run(sql`insert into order_events (order_id, type, created_at)
    select o.id, 'cancelled', ${seconds(now.getTime())} from orders o
    where o.status = 'cancelled' and not exists (select 1 from order_events e where e.order_id = o.id and e.type = 'cancelled')`);

  // In one transaction, so that an order somebody opens again at the same moment is either gone or stays whole.
  const gone = await db.transaction(async (tx) => {
    const due = await tx
      .select({ id: orders.id, number: orders.number })
      .from(orders)
      .where(and(eq(orders.status, "cancelled"), sql`${cancelledAt} < ${seconds(now.getTime() - CANCELLED_KEEP_DAYS * DAY)}`, not(mustStay)))
      .orderBy(asc(orders.id))
      .limit(PER_RUN);
    if (!due.length) return [];
    const joined = await tx
      .select({ id: orders.id, number: orders.number })
      .from(orders)
      .where(inArray(orders.mergedIntoId, due.map((o) => o.id)));
    const all = [...due, ...joined];
    const ids = all.map((o) => o.id);
    // Said here and not left to the references: what belongs to the order goes, what only mentions it stays.
    await tx.update(fbClaims).set({ orderId: null }).where(inArray(fbClaims.orderId, ids));
    await tx.update(loyaltyLedger).set({ orderId: null }).where(inArray(loyaltyLedger.orderId, ids));
    await tx.delete(fbMessages).where(inArray(fbMessages.orderId, ids));
    await tx.delete(orderEvents).where(inArray(orderEvents.orderId, ids));
    await tx.delete(orderItems).where(inArray(orderItems.orderId, ids));
    await tx.delete(orders).where(inArray(orders.id, ids));
    return all;
  });
  if (gone.length) console.log(`Deleted ${gone.length} orders cancelled over ${CANCELLED_KEEP_DAYS} days ago:`, gone.map((o) => o.number).join(", "));
  return gone.length;
}

/** For the admin, on a cancelled order: the day it will be deleted, or null when it stays. */
export async function deletionDay(orderId: number): Promise<Date | null> {
  const [order] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.status, "cancelled"), not(mustStay)))
    .limit(1);
  if (!order) return null;
  const [last] = await db
    .select({ at: orderEvents.createdAt })
    .from(orderEvents)
    .where(and(eq(orderEvents.orderId, orderId), eq(orderEvents.type, "cancelled")))
    .orderBy(desc(orderEvents.createdAt))
    .limit(1);
  // Not written down yet: the next daily run does it, and the time begins then.
  return new Date((last?.at.getTime() ?? Date.now()) + CANCELLED_KEEP_DAYS * DAY);
}
