"use server";

import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { visitorOf } from "@/lib/analytics";
import { getSession } from "@/lib/auth";
import { switchToCash } from "@/lib/card-orders";
import { quoteOnDelivery } from "@/lib/delivery-quote";
import { sendPurchase } from "@/lib/meta-capi";
import { cashDelivery } from "@/lib/order-changes";
import { notePayPanel } from "@/lib/order-events";
import { sendOrderPlaced } from "@/lib/order-mail";
import { awaitsCardPayment, createCheckout, isAwaitingPayment, openPayPanel, syncPayment } from "@/lib/stripe";

/** `url`: the panel cannot open, Stripe's page can. `settled`: there is nothing to pay on this order any more. */
export type PanelAnswer = { clientSecret: string } | { url: string } | { settled: true } | { error: true };

/** The same people whose visits to the order's page are written down (api/order-visit): not the shop, nobody who asked not to be. */
async function isCustomer() {
  const h = await headers();
  return h.get("dnt") !== "1" && visitorOf(h) !== null && (await getSession())?.role !== "admin";
}

/** The panel for paying by card on the page of an unpaid order (components/order/CardPanel.tsx). */
export async function openPanel(number: string): Promise<PanelAnswer> {
  const [order] = await db.select().from(orders).where(eq(orders.number, String(number))).limit(1);
  if (!order || !awaitsCardPayment(order)) return { settled: true };
  try {
    const place = await openPayPanel(order);
    if (!place) return { settled: true };
    if (place.url !== undefined) return { url: place.url };
    if (await isCustomer()) after(() => notePayPanel(order.id, "pay_open"));
    return { clientSecret: place.clientSecret };
  } catch (e) {
    console.error("Stripe panel failed", number, e);
    return { error: true };
  }
}

/** The panel did not load in the customer's browser; the admin sees it on the order. */
export async function panelFailed(number: string) {
  const [order] = await db.select().from(orders).where(eq(orders.number, String(number))).limit(1);
  if (order && awaitsCardPayment(order) && (await isCustomer())) await notePayPanel(order.id, "pay_failed");
}

/** Paying by card on Stripe's own page: opens a fresh one for an unpaid card order. */
export async function payOrder(number: string) {
  const [order] = await db.select().from(orders).where(eq(orders.number, number)).limit(1);
  if (!order || !awaitsCardPayment(order)) redirect(`/porachka/${encodeURIComponent(number)}`);
  // Paid already, in another tab or a moment ago: the order page says so.
  if (await syncPayment(order)) redirect(`/porachka/${encodeURIComponent(number)}`);
  let url: string | undefined;
  try {
    ({ url } = await createCheckout(order.id, { panel: false }));
  } catch (e) {
    console.error("Stripe checkout failed", number, e);
    redirect(`/porachka/${encodeURIComponent(number)}?plashtane=greshka`);
  }
  redirect(url!);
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
  const { shipping } = await quoteOnDelivery(order);
  if (shipping !== shippingShown) redirect(`${page}?plashtane=cena`);
  if (!(await switchToCash(order, shipping))) redirect(`${page}?plashtane=opitai`);
  after(() => sendOrderPlaced(order.id));
  after(() => sendPurchase(order.id));
  redirect(page);
}

const cashChoice = z.object({
  delivery: z.enum(["office", "address", "store"]),
  courier: z.string().trim().max(20).nullable(),
  officeCode: z.string().trim().max(40).nullable(),
  city: z.string().trim().max(80),
  address: z.string().trim().max(200),
});
export type CashChoice = z.infer<typeof cashChoice>;
/** The sums for a choice, what is wrong with it, or both when the price has just changed. */
export type CashAnswer = { shipping?: number; total?: number; error?: string; field?: string };

const awaiting = async (number: string) => {
  const [order] = await db.select().from(orders).where(eq(orders.number, String(number))).limit(1);
  return order && isAwaitingPayment(order) ? order : null;
};

/** What an unpaid card order costs when it goes to another place and is paid there (components/order/CashElsewhere.tsx). */
export async function quoteCashDelivery(number: string, raw: CashChoice): Promise<CashAnswer> {
  const choice = cashChoice.safeParse(raw);
  const order = choice.success ? await awaiting(number) : null;
  if (!choice.success || !order) return { error: "Поръчката току-що се промени. Обнови страницата." };
  const plan = await cashDelivery(order, choice.data);
  return plan.ok ? { shipping: plan.shipping, total: plan.total } : { error: plan.error, field: plan.field };
}

/** The unpaid card order goes to the chosen place instead, paid on receiving it. `shippingShown` as in payOnDelivery. */
export async function orderWithCash(number: string, raw: CashChoice, shippingShown: number): Promise<CashAnswer> {
  const page = `/porachka/${encodeURIComponent(number)}`;
  const choice = cashChoice.safeParse(raw);
  if (!choice.success) return { error: "Провери избраната доставка." };
  const order = await awaiting(number);
  if (!order || (await syncPayment(order))) redirect(page);
  const plan = await cashDelivery(order, choice.data);
  if (!plan.ok) return { error: plan.error, field: plan.field };
  if (plan.shipping !== shippingShown) return { shipping: plan.shipping, total: plan.total, error: "Цената на доставката току-що се промени. Виж новата сума и потвърди отново." };
  if (!(await switchToCash(order, plan.shipping, plan))) redirect(`${page}?plashtane=opitai`);
  after(() => sendOrderPlaced(order.id));
  after(() => sendPurchase(order.id));
  redirect(page);
}
