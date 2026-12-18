"use server";

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { switchToCash } from "@/lib/card-orders";
import { quoteShipping } from "@/lib/delivery-quote";
import { sendPurchase } from "@/lib/meta-capi";
import { sendOrderPlaced } from "@/lib/order-mail";
import { awaitsCardPayment, createCheckout, isAwaitingPayment, syncPayment } from "@/lib/stripe";

/** "Плати с карта" on the order page: opens a fresh Stripe payment page for an unpaid card order. */
export async function payOrder(number: string) {
  const [order] = await db.select().from(orders).where(eq(orders.number, number)).limit(1);
  if (!order || !awaitsCardPayment(order)) redirect(`/porachka/${encodeURIComponent(number)}`);
  // Paid already, in another tab or a moment ago: the order page says so.
  if (await syncPayment(order)) redirect(`/porachka/${encodeURIComponent(number)}`);
  let url: string;
  try {
    url = await createCheckout(order.id);
  } catch (e) {
    console.error("Stripe checkout failed", number, e);
    redirect(`/porachka/${encodeURIComponent(number)}?plashtane=greshka`);
  }
  redirect(url);
}

/**
 * "Плащане при доставка" on the order page of an unpaid card order: the order goes on as any other with cash on
 * delivery. `shippingShown` is the delivery price the customer was looking at; at another price they are asked again.
 */
export async function payOnDelivery(number: string, shippingShown: number) {
  const page = `/porachka/${encodeURIComponent(number)}`;
  const [order] = await db.select().from(orders).where(eq(orders.number, number)).limit(1);
  // A locker takes prepaid parcels only.
  if (!order || !isAwaitingPayment(order) || order.delivery === "box") redirect(page);
  if (await syncPayment(order)) redirect(page);
  const { shipping } = await quoteShipping({ ...order, payment: "cod" });
  if (shipping !== shippingShown) redirect(`${page}?plashtane=cena`);
  if (!(await switchToCash(order, shipping))) redirect(`${page}?plashtane=opitai`);
  after(() => sendOrderPlaced(order.id));
  after(() => sendPurchase(order.id));
  redirect(page);
}
