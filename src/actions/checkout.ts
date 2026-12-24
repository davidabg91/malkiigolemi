"use server";

import { and, eq, getTableColumns, inArray } from "drizzle-orm";
import { headers } from "next/headers";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { orderItems, orders, products, users } from "@/db/schema";
import { recordOrder, visitorOf } from "@/lib/analytics";
import { getSession } from "@/lib/auth";
import { panelKeyHere } from "@/lib/card-panel";
import { currentPushDeviceId } from "@/lib/push";
import { formatPrice, unitPriceFor } from "@/lib/format";
import { sendOrderPlaced } from "@/lib/order-mail";
import { orderNumber } from "@/lib/orders";
import { letterBehind, optOut, personOf } from "@/lib/letters";
import { getLoyaltySettings, pointsBalance, redeemable, syncOrderPoints } from "@/lib/loyalty";
import { freeDeliveryColumns, pricedColumns } from "@/lib/pricing";
import { freeOffers } from "@/lib/free-delivery";
import { choiceWord, lineName, matchColor, MAX_COLOR_LENGTH } from "@/lib/product-colors";
import { deliveryNote } from "@/lib/availability";
import { leftOf } from "@/lib/on-hand";
import { NotEnough, stockMoved, takeStock, whenFree } from "@/lib/stock";
import { getAvailableCities, savedOffice } from "@/lib/courier-offices";
import { sellable } from "@/lib/queries";
import { quoteShipping } from "@/lib/delivery-quote";
import { DELIVERY_METHODS, STORE } from "@/lib/site";
import { createCheckout, stripeConfigured } from "@/lib/stripe";
import { adSignals, sendPurchase } from "@/lib/meta-capi";

/** The basket as the browser knows it: ids and quantities. Names, prices and weights are read from the database. */
const basket = z
  .array(z.object({ id: z.number().int().positive(), qty: z.number().int().min(1).max(99), color: z.string().trim().max(MAX_COLOR_LENGTH).nullish() }))
  .min(1, "Количката е празна.")
  .max(100);

const input = z.object({
  name: z.string().trim().min(3, "Въведи име и фамилия.").max(80),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9 ]{8,15}$/, "Въведи валиден телефон."),
  email: z.string().trim().toLowerCase().pipe(z.email("Въведи валиден имейл.")),
  delivery: z.enum(DELIVERY_METHODS.map((d) => d.id) as [string, ...string[]]),
  courier: z.enum(["econt", "speedy", "boxnow", "pigeon"]).optional(),
  officeCode: z.string().trim().max(40).optional(),
  city: z.string().trim().max(80).default(""),
  address: z.string().trim().max(200).default(""),
  note: z.string().trim().max(500).optional(),
  /** Signed-in customers can keep these delivery details as their default. */
  saveAsDefault: z.boolean().optional(),
  payment: z.enum(["cod", "card"]).default("cod"),
  /** Ticked „Не искам седмичното писмо“ (lib/letters.ts). */
  noLetter: z.boolean().optional(),
  /** Signed-in customers can pay part of the goods with loyalty points. */
  usePoints: z.boolean().optional(),
  /** The delivery price the customer was looking at, in cents: the order is not taken at another price unseen. */
  shippingShown: z.number().int().min(0).max(100000).optional(),
  items: basket,
}).superRefine((d, ctx) => {
  // Store pickup needs no address; every courier option does.
  if (d.delivery === "store") return;
  if (d.delivery === "box" && d.payment !== "card") {
    ctx.addIssue({ code: "custom", path: ["payment"], message: "Доставката до автомат изисква плащане с карта." });
  }
  if (d.city.length < 2) ctx.addIssue({ code: "custom", path: ["city"], message: "Въведи населено място." });
  if (d.delivery === "office" || d.delivery === "box") {
    if (!d.courier) {
      ctx.addIssue({ code: "custom", path: ["courier"], message: "Избери куриер." });
    }
    if (!d.officeCode) {
      ctx.addIssue({ code: "custom", path: ["office"], message: d.delivery === "box" ? "Избери автомат." : "Избери офис на куриер." });
    }
  } else if (d.delivery === "address") {
    if (d.address.length < 3) {
      ctx.addIssue({ code: "custom", path: ["address"], message: "Въведи точен адрес (улица, номер)." });
    }
  }
});

const quoteInput = z.object({
  delivery: z.enum(DELIVERY_METHODS.map((d) => d.id) as [string, ...string[]]),
  courier: z.enum(["econt", "speedy", "boxnow", "pigeon"]).optional(),
  officeCode: z.string().trim().max(40).optional(),
  city: z.string().trim().max(80).optional(),
  payment: z.enum(["cod", "card"]),
  subtotal: z.number().int().min(0).max(10_000_000),
  items: basket,
});

/**
 * The delivery price for what the customer has chosen so far, for the checkout summary. Placing the order
 * asks again with the real basket, so nothing here is trusted later.
 */
export async function quoteDelivery(raw: z.input<typeof quoteInput>): Promise<{ shipping: number; exact: boolean } | null> {
  const parsed = quoteInput.safeParse(raw);
  if (!parsed.success) return null;
  const q = parsed.data;
  // A settlement we do not know is not sent on to the courier.
  if (q.delivery === "address" && !(q.city && getAvailableCities().some((c) => c.toLowerCase() === q.city!.toLowerCase()))) return null;
  const rows = await db
    .select({ id: products.id, name: products.name, unit: products.unit, description: products.description })
    .from(products)
    .where(inArray(products.id, [...new Set(q.items.map((i) => i.id))]));
  const items = q.items.flatMap((i) => {
    const p = rows.find((r) => r.id === i.id);
    return p ? [{ name: `${p.name} ${p.unit}`.trim(), qty: i.qty, color: i.color, product: p }] : [];
  });
  return quoteShipping({ ...q, items });
}

export type CheckoutInput = z.input<typeof input>;
export type CheckoutResult =
  | { ok: true; number: string; /** Card orders: Stripe's payment page, unless the order page has the panel. */ payUrl?: string; /** Card orders: paid in the panel on the order page. */ payHere?: boolean }
  | { ok: false; error: string; fieldErrors?: Record<string, string>; /** The delivery price now, when it differs from the one shown. */ shipping?: number; /** There is less of something than ordered: the cart is to be read again. */ short?: boolean };

/** What the customer is told when the site has less than the cart asks for, or null when everything is there. */
function shortages(lines: { productId: number; name: string; color: string | null; qty: number }[], rows: { id: number; onHand: number | null; colorOnHand: (number | null)[]; colorOptions: string[] }[]) {
  const said = lines.flatMap((l) => {
    const p = rows.find((r) => r.id === l.productId);
    const left = p ? leftOf(p, l.color) : 0;
    if (left === null || left >= l.qty) return [];
    const name = `„${lineName(l.name, l.color)}“`;
    return [left === 0 ? `От ${name} вече няма наличност.` : `От ${name} ${left === 1 ? "е останал само 1 брой" : `са останали само ${left} броя`}.`];
  });
  return said.length === 0 ? null : `${said.join(" ")} Поправи количката и опитай отново.`;
}

export async function placeOrder(raw: CheckoutInput): Promise<CheckoutResult> {
  const parsed = input.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      fieldErrors[key] ??= issue.message;
    }
    return { ok: false, error: "Моля, провери отбелязаните полета.", fieldErrors };
  }
  const data = parsed.data;
  if (data.delivery === "box" && data.payment !== "card") {
    return { ok: false, error: "Доставката до автомат изисква плащане с карта." };
  }
  const pickup = data.delivery === "store";
  const toOffice = data.delivery === "office" || data.delivery === "box";
  // The office's name and address come from our own list: the form only says which one was picked.
  const office = savedOffice(data.delivery, data.courier ?? null, data.officeCode ?? null);
  if (toOffice && !office) {
    return {
      ok: false,
      error: "Моля, провери отбелязаните полета.",
      fieldErrors: { office: data.delivery === "box" ? "Избери автомат от списъка." : "Избери офис от списъка." },
    };
  }
  const city = pickup ? STORE.city : (office?.city ?? data.city);
  const address = pickup ? STORE.address : (office?.address ?? data.address);

  // Merge duplicate lines, then price everything from the database — the client only tells us ids and quantities.
  const qtyById = new Map<number, number>();
  for (const i of data.items) qtyById.set(i.id, Math.min(99, (qtyById.get(i.id) ?? 0) + i.qty));

  // Priced now, with any live promotion, whatever the cart remembered.
  const rows = await db
    .select({ ...getTableColumns(products), ...pricedColumns, ...freeDeliveryColumns })
    .from(products)
    .where(and(inArray(products.id, [...qtyById.keys()]), sellable));
  if (rows.length !== qtyById.size) {
    return { ok: false, error: "Някои продукти вече не се предлагат. Обнови количката и опитай отново." };
  }
  // One line per product, or per colour of it for a product sold in several. The price for quantity counts
  // all colours of the product together.
  const lines: { productId: number; name: string; sku: string; qty: number; price: number; color: string | null; deliveryTime: string | null }[] = [];
  for (const p of rows) {
    const price = unitPriceFor(p, qtyById.get(p.id)!);
    const name = `${p.name} ${p.unit}`.trim();
    const deliveryTime = deliveryNote(p);
    if (p.colorOptions.length === 0) {
      lines.push({ productId: p.id, name, sku: p.sku, qty: qtyById.get(p.id)!, price, color: null, deliveryTime });
      continue;
    }
    const qtyByColor = new Map<string, number>();
    for (const i of data.items) {
      if (i.id !== p.id) continue;
      const color = matchColor(p.colorOptions, i.color);
      if (!color) {
        return { ok: false, error: `Избери ${choiceWord(p.colorOptions)} за „${p.name}“ от страницата на продукта и го добави отново в количката.` };
      }
      qtyByColor.set(color, (qtyByColor.get(color) ?? 0) + i.qty);
    }
    for (const [color, qty] of qtyByColor) {
      // A colour with a price of its own costs that, whatever the product's price for quantity is.
      lines.push({ productId: p.id, name, sku: p.sku, qty, price: unitPriceFor(p, qtyById.get(p.id)!, color), color, deliveryTime });
    }
  }
  // Said before anything is asked of the courier; it is checked again while the order is being saved.
  const short = shortages(lines, rows);
  if (short) return { ok: false, error: short, short: true };
  const subtotal = lines.reduce((sum, l) => sum + l.price * l.qty, 0);
  const goods = lines.map((l) => ({ ...l, product: rows.find((p) => p.id === l.productId) }));
  // A product that ships free makes the whole parcel free with its courier; read from the database, like the prices.
  const { shipping } = await quoteShipping({ delivery: data.delivery, courier: data.courier, officeCode: office?.code, city, payment: data.payment, subtotal, items: goods, free: freeOffers(rows) });
  if (data.shippingShown != null && data.shippingShown !== shipping) {
    return { ok: false, error: `Цената на доставката е ${shipping === 0 ? "безплатна" : formatPrice(shipping)}. Провери общата сума и потвърди отново.`, shipping };
  }
  const session = await getSession();
  // The phone the order comes from, when it has notifications on, hears about this order too.
  const pushDeviceId = await currentPushDeviceId();
  // Only with the customer's consent to advertising cookies (see lib/meta-capi.ts).
  const adConsent = await adSignals();
  // Whether the weekly letter brought this order, and whose address asked not to get it. Before the transaction, and
  // never a reason to lose the order.
  const letterId = await letterBehind(data.email).catch(() => null);
  const noLetterFor = data.noLetter ? await personOf(data.email) : null;
  const number = orderNumber();

  let orderId = 0;
  let counted = false;
  const save = () =>
    db.transaction(async (tx) => {
      // The goods first: of two orders at once for the last piece, the second finds none and nothing of it is saved.
      const taken: number[] = [];
      for (const l of lines) taken.push(await takeStock(tx, l));
      counted = taken.some((n) => n > 0);
      // Points are counted inside the transaction, so two orders at once cannot spend the same points.
      let discount = 0;
      let pointsUsed = 0;
      if (session && data.usePoints) {
        const loyalty = await getLoyaltySettings(tx);
        ({ points: pointsUsed, discount } = redeemable(await pointsBalance(session.uid, tx), subtotal, loyalty));
      }
      const [order] = await tx
        .insert(orders)
        .values({
          number,
          userId: session?.uid ?? null,
          pushSubscriptionId: pushDeviceId,
          name: data.name,
          phone: data.phone,
          email: data.email,
          delivery: data.delivery,
          courier: pickup ? null : (data.courier ?? null),
          officeCode: office?.code ?? null,
          officeName: office?.name ?? null,
          city,
          address,
          note: data.note || null,
          payment: data.payment,
          subtotal,
          shipping,
          discount,
          pointsUsed,
          total: subtotal + shipping - discount,
          adConsent,
          letterId,
        })
        .returning({ id: orders.id });
      orderId = order.id;
      await tx.insert(orderItems).values(lines.map((l, i) => ({ ...l, orderId: order.id, stockTaken: taken[i] })));
      if (noLetterFor) await optOut(noLetterFor, "checkout", tx);
      // Writes the "used points" line in the customer's history.
      if (pointsUsed > 0) await syncOrderPoints(tx, order.id);
    });
  try {
    await whenFree(save);
  } catch (e) {
    if (e instanceof NotEnough) {
      const now = await db.select({ id: products.id, onHand: products.onHand, colorOnHand: products.colorOnHand, colorOptions: products.colorOptions }).from(products).where(inArray(products.id, [...qtyById.keys()]));
      return { ok: false, error: shortages(lines, now) ?? "Наличността току-що се промени. Опитай отново.", short: true };
    }
    console.error("placeOrder failed", e);
    return { ok: false, error: "Възникна грешка при записване на поръчката. Опитай отново." };
  }

  if (counted) stockMoved();
  if (session && data.saveAsDefault) {
    // Only when asked: silently overwriting a saved address with a one-off gift delivery would be annoying.
    await db
      .update(users)
      .set({
        phone: data.phone,
        preferredDelivery: data.delivery,
        // Pickup has no courier or address of its own, so keep whatever the customer had saved.
        ...(pickup
          ? {}
          : {
              preferredCourier: data.courier ?? null,
              preferredOfficeCode: office?.code ?? null,
              preferredOfficeName: office?.name ?? null,
              city,
              address,
            }),
      })
      .where(eq(users.id, session.uid))
      .catch(() => {});
  }
  // For the visitor statistics: this visit ended in an order.
  const visitor = session?.role === "admin" ? null : visitorOf(await headers());
  if (visitor) after(() => recordOrder(visitor, subtotal + shipping));
  if (data.payment === "card" && stripeConfigured()) {
    // The "order received" e-mails wait for the payment (see recordPayment). If Stripe cannot open the
    // page now, the order page offers to pay again.
    const place = await panelKeyHere()
      .then((key) => createCheckout(orderId, { panel: key !== null }))
      .catch((e) => {
        console.error("Stripe checkout failed", number, e);
        return undefined;
      });
    return { ok: true, number, payUrl: place?.url, payHere: Boolean(place?.clientSecret) };
  }
  after(() => sendOrderPlaced(orderId));
  // Card orders are reported to Meta once paid (recordPayment).
  if (adConsent) after(() => sendPurchase(orderId));
  return { ok: true, number };
}
