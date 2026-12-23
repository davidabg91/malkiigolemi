import "server-only";
import { and, eq, inArray, isNotNull, notInArray } from "drizzle-orm";
import { db } from "@/db";
import { orders, settings, type Order } from "@/db/schema";
import {
  deleteEcontLabels,
  EcontError,
  econtLabel,
  econtProfiles,
  econtStatuses,
  type EcontLabelInput,
  type EcontLabelResult,
  type EcontParty,
  type RefusalPayer,
} from "./econt";
import { getEcontSettings, missingSenderFields, saveEcontSettings, type EcontSettings } from "./econt-settings";
import { changeOrderStatus } from "./order-status";
import { awaitsCardPayment } from "./stripe";
import { lineName } from "./product-colors";
import { orderWeight, parcelWeight, type WeighedLine } from "./product-weight";

/** Per-waybill choices the admin can change before creating it. */
export type WaybillOptions = {
  weight: number;
  packCount: number;
  /** Cash on delivery in euro. */
  cod: number;
  description: string;
  /** Before paying, the customer may: nothing, look inside, or look and try the goods out. */
  review: "none" | "inspect" | "test";
  /** Who pays Econt if the customer then refuses the parcel. */
  refusal: RefusalPayer;
  /** How the shop pays Econt, when the delivery is the shop's to pay: on handing the parcel over, or on account. */
  senderPayment: EcontSettings["senderPayment"];
  pickup?: { from: string; to: string } | null;
};

type OrderWithItems = Order & { items: (WeighedLine & { price: number })[] };

/** Why an order cannot get an Econt waybill, or null when it can. */
export function waybillBlocker(order: Order): string | null {
  if (order.courier !== "econt" || order.delivery === "store") return "Поръчката не е с доставка чрез Еконт.";
  if (order.status === "cancelled") return "Поръчката е отказана.";
  if (order.status === "merged") return "Поръчката е обединена с друга и пътува с нея.";
  if (awaitsCardPayment(order)) return "Поръчката още не е платена с карта.";
  if ((order.delivery === "office" || order.delivery === "box") && !order.officeCode) return "В поръчката няма избран офис на Еконт.";
  if (order.delivery === "address" && (!order.city.trim() || !order.address.trim())) return "В поръчката няма пълен адрес за доставка.";
  return null;
}

/**
 * Who pays Econt for the delivery. The customer only when the shop's settings say so and the order has a delivery
 * still to be paid: never when it is free or was paid by card (what is left of it then is in the cash on delivery).
 */
export const deliveryPayer = (order: Order, s: EcontSettings) => (order.payment === "cod" && order.shipping > 0 ? s.payer : "sender");

/**
 * A waybill by which Econt will collect the delivery from the customer although it is not theirs to pay: until
 * 2026-12-23 every waybill followed the shop's settings alone, whatever the order said.
 */
export const chargesCustomerByMistake = (order: Order, s: EcontSettings) =>
  Boolean(order.trackingNumber) && order.shippingCost === 0 && s.payer === "receiver" && deliveryPayer(order, s) === "sender";

/** The suggested waybill for an order: cash on delivery for the amount the customer still owes, the weight written on the goods. */
export function defaultWaybill(order: OrderWithItems, s: EcontSettings): WaybillOptions {
  const owed = order.payment === "cod" ? order.total - (deliveryPayer(order, s) === "receiver" ? order.shipping : 0) : order.dueOnDelivery;
  const goods = order.items.map((i) => `${lineName(i.name, i.color)}${i.qty > 1 ? ` ×${i.qty}` : ""}`).join(", ");
  return {
    weight: parcelWeight(orderWeight(order.items), s.defaultWeight),
    packCount: 1,
    cod: Math.max(0, owed) / 100,
    description: `Поръчка ${order.number}: ${goods}`.slice(0, 200),
    review: s.testBeforePay ? "test" : s.inspectBeforePay ? "inspect" : "none",
    refusal: s.refusal,
    senderPayment: s.senderPayment,
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The goods as Econt wants them for an agreement "по департамент". Each row counts once and carries its whole
 * sum (the quantity is in the text), so the rows add up to exactly the cash on delivery: also after a discount,
 * with delivery inside the sum, or when the admin typed another amount.
 */
export function packingList(order: OrderWithItems, o: WaybillOptions) {
  const cod = round2(o.cod);
  let rows = order.items
    .filter((i) => i.qty > 0 && i.price > 0)
    .map((i) => ({ description: `${lineName(i.name, i.color)}${i.qty > 1 ? ` × ${i.qty}` : ""}`.slice(0, 100), price: round2((i.qty * i.price) / 100) }));
  if (!rows.length) rows = [{ description: o.description.slice(0, 100), price: cod }];
  const total = round2(rows.reduce((a, r) => a + r.price, 0));
  if (total > cod) {
    for (const r of rows) r.price = round2((r.price * cod) / total);
    const big = rows.reduce((a, r) => (r.price > a.price ? r : a), rows[0]);
    big.price = round2(big.price + cod - rows.reduce((a, r) => a + r.price, 0));
  } else if (total < cod) {
    rows.push({ description: "Доставка и други", price: round2(cod - total) });
  }
  rows = rows.filter((r) => r.price > 0);
  // The parcel's weight, shared by the value of the rows.
  const weights = rows.map((r) => Math.max(0.01, round2((o.weight * r.price) / (cod || 1))));
  const top = weights.indexOf(Math.max(...weights));
  weights[top] = Math.max(0.01, round2(weights[top] + o.weight - weights.reduce((a, w) => a + w, 0)));
  return rows.map((r, i) => ({ ...r, weight: weights[i] }));
}

/**
 * The agreement the collected cash on delivery is paid out by. The one chosen in Куриери → Еконт; when none is
 * chosen yet and the shop's profile has exactly one agreement by bank, that one, remembered from then on.
 */
async function payoutFor(s: EcontSettings): Promise<{ template: string; client: string; packing: boolean; label: string } | null> {
  if (s.codTemplate) return { template: s.codTemplate, client: s.codClient, packing: s.codPacking, label: s.codLabel || `споразумение № ${s.codTemplate}` };
  if (!s.senderClientId) return null;
  const profile = (await econtProfiles()).find((p) => p.id === s.senderClientId);
  const bank = profile?.codAgreements.filter((a) => a.method === "bank") ?? [];
  if (bank.length !== 1) return null;
  const [a] = bank;
  await saveEcontSettings({ ...s, codTemplate: a.num, codLabel: a.text, codClient: a.client, codPacking: a.department });
  return { template: a.num, client: a.client, packing: a.department, label: a.text };
}

/**
 * Sends the waybill to Econt. The shop can pay on account only with a client number at Econt, sent along with the
 * waybill. Without one, or when Econt does not take it, the shop pays in cash on handing the parcel over: the waybill
 * is made all the same, and the setting is put right so that the next form already says so.
 */
async function sendLabel(order: OrderWithItems, s: EcontSettings, o: WaybillOptions, mode: "calculate" | "create"): Promise<EcontLabelResult> {
  const input = labelInput(order, s, o);
  if (input.payer !== "sender") return sendWithPayout(input, order, s, o, mode);
  let now = s;
  if (input.senderPayment === "credit") {
    const clientNumber = s.senderClientId ? (await econtProfiles()).find((p) => p.id === s.senderClientId)?.clientNumber : null;
    if (clientNumber) {
      try {
        return { ...(await sendWithPayout({ ...input, sender: { ...input.sender, clientNumber } }, order, s, o, mode)), shopPays: "credit" };
      } catch (e) {
        if (!(e instanceof EcontError) || !/клиентски номер/i.test(e.message)) throw e;
      }
    }
    now = { ...s, senderPayment: "cash" };
    await saveEcontSettings(now);
  }
  return { ...(await sendWithPayout({ ...input, senderPayment: "cash" }, order, now, o, mode)), shopPays: "cash" };
}

/** Adds the shop's payout agreement for the cash on delivery; `payout` in the answer says in words how the money comes. */
async function sendWithPayout(input: EcontLabelInput, order: OrderWithItems, s: EcontSettings, o: WaybillOptions, mode: "calculate" | "create"): Promise<EcontLabelResult> {
  if (o.cod <= 0) return econtLabel(input, mode);
  const payout = await payoutFor(s);
  if (!payout) {
    const label = await econtLabel({ ...input, codTemplate: null }, mode);
    return { ...label, payout: "Няма избрано споразумение за наложен платеж: Еконт изплаща сумата по подразбиране (на каса). Избери го в Куриери → Еконт." };
  }
  const withPayout = { ...input, codTemplate: payout.template, codClient: payout.client || null };
  const list = packingList(order, o);
  try {
    return { ...(await econtLabel({ ...withPayout, packingList: payout.packing ? list : null }, mode)), payout: payout.label };
  } catch (e) {
    // The profile did not say the agreement is "по департамент": the same waybill again, with the goods listed.
    if (!(e instanceof EcontError) || payout.packing || !/опис|департамент/i.test(e.message)) throw e;
    return { ...(await econtLabel({ ...withPayout, packingList: list }, mode)), payout: payout.label };
  }
}

/** The shop as the sender of a waybill, from its Econt settings. */
export function econtSender(s: EcontSettings): EcontParty {
  return {
    name: s.senderClientId ? s.senderClientName || s.senderName : s.senderName,
    phone: s.senderPhone,
    clientId: s.senderClientId,
    agentName: s.senderClientCompany ? s.senderAgent : null,
    officeCode: s.senderMode === "office" ? s.senderOfficeCode : null,
    city: s.senderCity,
    address: s.senderAddress,
  };
}

function labelInput(order: Order, s: EcontSettings, o: WaybillOptions): EcontLabelInput {
  const toOffice = order.delivery === "office" || order.delivery === "box";
  return {
    sender: econtSender(s),
    receiver: {
      name: order.name,
      phone: order.phone,
      officeCode: toOffice ? order.officeCode : null,
      city: order.city,
      address: order.address,
    },
    orderNumber: order.number,
    description: o.description,
    weight: o.weight,
    packCount: o.packCount,
    cod: o.cod,
    payer: deliveryPayer(order, s),
    senderPayment: o.senderPayment,
    inspectBeforePay: o.review !== "none",
    testBeforePay: o.review === "test",
    refusal: o.refusal,
    sms: s.sms,
    codTemplate: s.codTemplate || null,
    codClient: s.codClient || null,
    pickup: s.senderMode === "address" ? (o.pickup ?? null) : null,
  };
}

async function loadOrder(orderId: number) {
  const order = await db.query.orders.findFirst({ where: eq(orders.id, orderId), with: { items: true } });
  if (!order) throw new EcontError("Поръчката не е намерена.");
  const blocker = waybillBlocker(order);
  if (blocker) throw new EcontError(blocker);
  const s = await getEcontSettings();
  const missing = missingSenderFields(s);
  if (missing.length) throw new EcontError(`Първо попълни в Куриери → Еконт: ${missing.join(", ")}.`);
  return { order, s };
}

/** Prices the waybill without creating it. */
export async function quoteWaybill(orderId: number, options: WaybillOptions): Promise<EcontLabelResult> {
  const { order, s } = await loadOrder(orderId);
  return sendLabel(order, s, options, "calculate");
}

/**
 * Creates the real waybill and stores its number, PDF and price on the order.
 * A new order becomes "confirmed"; it turns "shipped" once Econt has the parcel (see syncShipments).
 */
export async function createWaybill(orderId: number, options: WaybillOptions): Promise<EcontLabelResult> {
  const { order, s } = await loadOrder(orderId);
  if (order.trackingNumber) throw new EcontError(`Поръчката вече има товарителница ${order.trackingNumber}.`);
  const label = await sendLabel(order, s, options, "create");
  if (!label.shipmentNumber) throw new EcontError("Еконт не върна номер на товарителница.");
  await db
    .update(orders)
    .set({
      trackingNumber: label.shipmentNumber,
      waybillUrl: label.pdfUrl,
      // What is not the customer's is the shop's, also when it pays on account and Econt names no sum due.
      shippingCost: Math.round((label.senderDue || label.price - label.receiverDue) * 100),
      shipmentStatus: "Товарителницата е създадена",
      trackingEvents: null,
      trackedAt: new Date(),
    })
    .where(eq(orders.id, order.id));
  if (order.status === "new") await changeOrderStatus(order.id, "confirmed", { allowedFrom: ["new"] });
  return label;
}

/** Cancels the waybill at Econt (possible until Econt accepts the parcel) and clears it from the order. */
export async function deleteWaybill(orderId: number) {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order?.trackingNumber) throw new EcontError("Поръчката няма товарителница.");
  const refused = await deleteEcontLabels([order.trackingNumber]);
  if (refused[order.trackingNumber]) throw new EcontError(refused[order.trackingNumber]);
  await db
    .update(orders)
    .set({ trackingNumber: null, waybillUrl: null, shippingCost: null, shipmentStatus: null, trackingEvents: null, trackedAt: null })
    .where(eq(orders.id, order.id));
}

/**
 * Asks Econt about open Econt shipments (or the given orders) and brings the orders up to date:
 * stores the courier's status and history, marks the order "shipped" once Econt has the parcel
 * and "delivered" once the customer has it. Returns how many orders it checked.
 */
export async function syncShipments(orderIds?: number[]): Promise<number> {
  const open = await db
    .select({ id: orders.id, number: orders.trackingNumber, status: orders.status })
    .from(orders)
    .where(
      and(
        eq(orders.courier, "econt"),
        isNotNull(orders.trackingNumber),
        orderIds?.length ? inArray(orders.id, orderIds) : notInArray(orders.status, ["delivered", "cancelled", "merged"]),
      ),
    );
  for (let i = 0; i < open.length; i += 100) {
    const batch = open.slice(i, i + 100);
    const statuses = await econtStatuses(batch.map((o) => o.number!));
    const byNumber = new Map(statuses.map((s) => [s.shipmentNumber, s]));
    for (const o of batch) {
      const s = byNumber.get(o.number!);
      if (!s || s.error) continue;
      await db
        .update(orders)
        .set({ shipmentStatus: s.status, trackingEvents: JSON.stringify(s.events), trackedAt: new Date() })
        .where(eq(orders.id, o.id));
      if (s.deliveredAt && !s.returned) await changeOrderStatus(o.id, "delivered", { allowedFrom: ["new", "confirmed", "shipped"] });
      else if (s.sentAt) await changeOrderStatus(o.id, "shipped", { allowedFrom: ["new", "confirmed"] });
    }
  }
  return open.length;
}

const LAST_SYNC = "econt_last_sync";

/** Whether Econt was last asked more than `minutes` ago. */
export async function shipmentsStale(minutes = 20) {
  const [row] = await db.select().from(settings).where(eq(settings.key, LAST_SYNC)).limit(1);
  return !row || Date.now() - Number(row.value) >= minutes * 60_000;
}

/** syncShipments, at most every `minutes`; for page views, so tracking stays fresh without a frequent cron. */
export async function syncShipmentsIfStale(minutes = 20) {
  if (!(await shipmentsStale(minutes))) return;
  const now = String(Date.now());
  await db.insert(settings).values({ key: LAST_SYNC, value: now }).onConflictDoUpdate({ target: settings.key, set: { value: now } });
  try {
    await syncShipments();
  } catch (e) {
    console.error("Econt tracking sync failed:", e);
  }
}
