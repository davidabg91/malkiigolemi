import type { Order } from "@/db/schema";

/**
 * What was paid by card for an order and what is still to be settled. The shop can change an order that is already paid:
 * a dearer delivery (`dueOnDelivery`) or other goods (`goodsDue`, above or below what was paid). No money moves by
 * itself, so what was paid is always total - dueOnDelivery + refundDue. Works in the browser too.
 */

type Sums = Pick<Order, "total" | "shipping" | "dueOnDelivery" | "refundDue" | "goodsDue">;

/** What the customer paid by card, for an order that is paid. */
export const cardPaid = (o: Pick<Sums, "total" | "dueOnDelivery" | "refundDue">) => o.total - o.dueOnDelivery + o.refundDue;

/** The part of the delivery the customer still owes, because it became dearer after the payment. */
export const shippingDue = (o: Pick<Sums, "dueOnDelivery" | "refundDue" | "goodsDue">) => o.dueOnDelivery - o.refundDue - o.goodsDue;

/** The delivery a card order's customer has paid by card. */
export const paidShipping = (o: Pick<Sums, "shipping" | "dueOnDelivery" | "refundDue" | "goodsDue">) => o.shipping - shippingDue(o);

/** The two sides of what is to be settled, from its parts: only one of them is ever more than 0. */
export function settle(shipping: number, goodsDue: number) {
  const more = shipping + goodsDue;
  return { dueOnDelivery: Math.max(0, more), refundDue: Math.max(0, -more), goodsDue };
}

/** How the customer pays what is left of an order paid by card. At a locker nobody takes money. */
export const dueWhere = (delivery: string) => (delivery === "store" ? "в магазина" : delivery === "box" ? "преди изпращането" : "при получаване");
