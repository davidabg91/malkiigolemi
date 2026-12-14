"use server";

import { and, eq, getTableColumns, sql } from "drizzle-orm";
import { refresh, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { fbClaims, fbContacts, fbPosts, orderItems, orders, products } from "@/db/schema";
import { assertAdmin } from "@/lib/auth";
import { savedOffice } from "@/lib/courier-offices";
import { isCourierId } from "@/lib/couriers";
import { fbContactKey } from "@/lib/fb-contacts";
import {
  addClaimByHand,
  autoOrderClaims,
  dropAutomaticMessages,
  dropSkippedClaims,
  markOrderReady,
  notifyPostReady,
  type PostReadyResult,
  postHasPrice,
  postPrice,
  readyWhenComplete,
  refreshPostLines,
  removeOrderItems,
  getFbOrderSettings,
  saveFbOrderSettings,
  splitArrivedPart,
  splitOrder,
  takeStatedPrices,
  unmarkOrderReady,
} from "@/lib/fb-orders";
import { goodsInShop, lineArrived, lineBack, orderFromSupplier, parseGoodsKey, receiveSupplierOrder, removeSupplierOrder } from "@/lib/fb-supply";
import { getFbReplySettings, saveFbReplySettings } from "@/lib/fb-reply";
import { getFbShareSettings, saveFbShareSettings } from "@/lib/fb-share";
import { FB_SWITCHES, type FbSwitch } from "@/lib/fb-switches";
import { setFbBotPaused } from "@/lib/fb-bot";
import { type FbPeriod, startOfSofiaDay } from "@/lib/fb-since";
import { parseEuro, unitPriceFor } from "@/lib/format";
import { orderNumber } from "@/lib/orders";
import { freeDeliveryColumns, pricedColumns } from "@/lib/pricing";
import { freeOffers } from "@/lib/free-delivery";
import { CATALOG_TAG } from "@/lib/queries";
import { DELIVERY_METHODS, shippingFor, STORE } from "@/lib/site";
import { colorChoices, matchColor } from "@/lib/product-colors";
import { parseSkipWords, parseVariantLines } from "@/lib/fb-parse";
import { deliveryNote } from "@/lib/availability";
import { takeStock } from "@/lib/stock";

export type FbFormState = { ok?: boolean; error?: string; fieldErrors?: Record<string, string>; orderNumber?: string } | undefined;

const orderSchema = z
  .object({
    name: z.string().trim().min(2, "Въведи име.").max(80),
    phone: z.string().trim().regex(/^\+?[0-9 ]{8,15}$/, "Въведи валиден телефон."),
    email: z.union([z.literal(""), z.string().trim().toLowerCase().pipe(z.email("Невалиден имейл."))]),
    qty: z.coerce.number().int().min(1, "Поне 1 бр.").max(99),
    /** For a product sold in several colours: which one. */
    color: z.string().trim().max(40).optional(),
    delivery: z.enum(DELIVERY_METHODS.map((m) => m.id) as [string, ...string[]]),
    courier: z.string().trim().optional(),
    officeCode: z.string().trim().max(40).optional(),
    city: z.string().trim().max(80).default(""),
    address: z.string().trim().max(200).default(""),
  })
  .superRefine((d, ctx) => {
    if (d.delivery === "store") return;
    if (!isCourierId(d.courier)) ctx.addIssue({ code: "custom", path: ["courier"], message: "Избери куриер." });
    if (d.delivery === "address") {
      if (d.city.length < 2) ctx.addIssue({ code: "custom", path: ["city"], message: "Въведи населено място." });
      if (d.address.length < 3) ctx.addIssue({ code: "custom", path: ["address"], message: "Въведи адрес." });
    } else if (!d.officeCode) {
      ctx.addIssue({ code: "custom", path: ["office"], message: d.delivery === "box" ? "Избери автомат." : "Избери офис." });
    }
  });

/** Turns one claim into a real order, takes the stock, and remembers the details for this Facebook name. */
export async function orderFromClaim(claimId: number, _prev: FbFormState, formData: FormData): Promise<FbFormState> {
  await assertAdmin();
  const parsed = orderSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0] ?? "form")] ??= issue.message;
    return { error: "Провери отбелязаните полета.", fieldErrors };
  }
  const d = parsed.data;

  const [claim] = await db.select().from(fbClaims).where(eq(fbClaims.id, claimId)).limit(1);
  if (!claim) return { error: "Заявката не е намерена." };
  if (claim.status !== "pending") return { error: "Заявката вече е обработена." };
  const [post] = await db.select().from(fbPosts).where(eq(fbPosts.id, claim.postId)).limit(1);
  if (!post) return { error: "Постът не е намерен." };

  // A shop product is priced live and takes stock; a hand-typed one has its own price and no stock.
  const [product] = post.productId
    ? await db.select({ ...getTableColumns(products), ...pricedColumns, ...freeDeliveryColumns }).from(products).where(eq(products.id, post.productId)).limit(1)
    : [];
  if (post.productId && !product) return { error: "Продуктът от поста вече не съществува." };
  if (!product && !postHasPrice(post)) return { error: "Първо избери продукта на поста или въведи цена (най-горе на страницата)." };
  if (product && product.stock < d.qty) return { error: `Няма достатъчна наличност (остават ${product.stock} бр).` };
  // A product sold in several colours is counted per colour, so the order has to say which.
  let color: string | null = null;
  if (product && product.colorOptions.length > 0) {
    color = matchColor(product.colorOptions, d.color);
    if (!color) return { error: "Провери отбелязаните полета.", fieldErrors: { color: "Избери цвят." } };
    const left = colorChoices({ colors: product.colorOptions, colorStock: product.colorStock }).find((c) => c.name === color)?.stock ?? 0;
    if (left < d.qty) return { error: `От цвят „${color}“ остават ${left} бр.`, fieldErrors: { color: left === 0 ? "Изчерпан." : `Остават ${left} бр.` } };
  } else if (!product && post.options.length > 0) {
    // A product typed in by hand with variants: no stock to count, but the order has to say which one.
    color = matchColor(post.options, d.color);
    if (!color) return { error: "Провери отбелязаните полета.", fieldErrors: { color: "Избери вариант." } };
  }

  const pickup = d.delivery === "store";
  const office = savedOffice(d.delivery, d.courier ?? null, d.officeCode ?? null);
  if ((d.delivery === "office" || d.delivery === "box") && !office) {
    return { error: "Провери отбелязаните полета.", fieldErrors: { office: "Избери офис от списъка." } };
  }
  const city = pickup ? STORE.city : (office?.city ?? d.city);
  const address = pickup ? STORE.address : (office?.address ?? d.address);

  const price = product ? unitPriceFor(product, d.qty, color) : postPrice(post, color);
  if (price <= 0) return { error: "Този вариант още няма цена: въведи я най-горе на страницата." };
  const subtotal = price * d.qty;
  // Paid on delivery, so a product's free delivery (card only, lib/free-delivery.ts) does not apply.
  const shipping = shippingFor(d.delivery, subtotal, d.courier, product ? freeOffers([product]) : null, "cod");
  const number = orderNumber();

  try {
    await db.transaction(async (tx) => {
      // Claim it first and only while still pending, so a double click cannot create two orders.
      const taken = await tx
        .update(fbClaims)
        .set({ status: "ordered", qty: d.qty, orderedBy: "hand", skipReason: null })
        .where(and(eq(fbClaims.id, claim.id), eq(fbClaims.status, "pending")))
        .returning({ id: fbClaims.id });
      if (taken.length === 0) throw new Error("ALREADY_DONE");

      const [order] = await tx
        .insert(orders)
        .values({
          number,
          name: d.name,
          phone: d.phone,
          email: d.email,
          delivery: d.delivery,
          courier: pickup ? null : (d.courier ?? null),
          officeCode: office?.code ?? null,
          officeName: office?.name ?? null,
          city,
          address,
          note: `Facebook: „${claim.comment}“`,
          subtotal,
          shipping,
          total: subtotal + shipping,
          status: "confirmed",
          source: "facebook",
        })
        .returning({ id: orders.id });
      await tx.insert(orderItems).values({
        orderId: order.id,
        productId: product?.id ?? null,
        name: product ? `${product.name} ${product.unit}`.trim() : post.productName,
        sku: product?.sku ?? "FB",
        price,
        qty: d.qty,
        color,
        deliveryTime: product ? deliveryNote(product) : null,
        fbPostId: post.id,
      });
      if (product && (await takeStock(tx, product, d.qty, color)) === null) throw new Error("OUT_OF_STOCK");
      await tx.update(fbClaims).set({ orderId: order.id }).where(eq(fbClaims.id, claim.id));

      // Next time this name comments, the form opens the way it was filled now.
      const remembered = {
        name: d.name,
        phone: d.phone,
        email: d.email,
        delivery: d.delivery,
        courier: pickup ? null : (d.courier ?? null),
        officeCode: office?.code ?? null,
        city: pickup ? "" : city,
        address: d.delivery === "address" ? address : "",
        updatedAt: new Date(),
      };
      for (const key of new Set([fbContactKey(claim.name), fbContactKey(d.name)])) {
        await tx.insert(fbContacts).values({ key, ...remembered }).onConflictDoUpdate({ target: fbContacts.key, set: remembered });
      }
    });
  } catch (e) {
    if (e instanceof Error && e.message === "OUT_OF_STOCK") return { error: "Наличността току-що се промени. Опитай отново." };
    if (e instanceof Error && e.message === "ALREADY_DONE") return { error: "Заявката вече е обработена." };
    console.error("orderFromClaim failed", e);
    return { error: "Неуспешно създаване на поръчката." };
  }

  if (product) updateTag(CATALOG_TAG);
  refresh();
  return { ok: true, orderNumber: number };
}

export async function setClaimStatus(claimId: number, status: "pending" | "rejected"): Promise<void> {
  await assertAdmin();
  // An ordered claim is changed through its order, never back to pending from here.
  await db
    .update(fbClaims)
    .set({ status, skipReason: status === "rejected" ? "admin" : null })
    .where(and(eq(fbClaims.id, claimId), sql`${fbClaims.status} != 'ordered'`));
  refresh();
}

/**
 * Админ → От Facebook, "За проверка": an admin puts a comment into its person's order, with the number of
 * pieces (and the colour) they read in it.
 */
export async function addClaimToPersonOrder(claimId: number, _prev: FbFormState, formData: FormData): Promise<FbFormState> {
  await assertAdmin();
  const result = await addClaimByHand(claimId, Math.floor(Number(formData.get("qty") ?? 0)), String(formData.get("color") ?? "").trim() || null);
  if (!result.ok) return { error: result.error, fieldErrors: result.field ? { [result.field]: result.error } : undefined };
  if (result.stockChanged) updateTag(CATALOG_TAG);
  refresh();
  return { ok: true };
}

/** Picks the shop product for a post the extension could not match by itself. */
export async function setFbPostProduct(postId: number, formData: FormData): Promise<void> {
  await assertAdmin();
  const id = Number(formData.get("productId"));
  const [product] = Number.isInteger(id) && id > 0 ? await db.select().from(products).where(eq(products.id, id)).limit(1) : [];
  if (!product) return;
  await db
    .update(fbPosts)
    .set({ productId: product.id, productName: `${product.name} ${product.unit}`.trim(), price: null, options: [], optionPrices: [] })
    .where(eq(fbPosts.id, postId));
  // What open orders took under the post's title becomes this product; then the claims that were waiting
  // only for the product go into their people's orders.
  const lines = await refreshPostLines(postId);
  const auto = await autoOrderClaims(postId);
  if (lines.stockChanged || auto.stockChanged) updateTag(CATALOG_TAG);
  refresh();
}

export type FbHandProductState = { ok?: boolean; ordered?: number; updated?: number; error?: string; fieldErrors?: Record<string, string> } | undefined;

/**
 * Админ → От Facebook, "Постове": the product of a post without one from the site, typed in by hand. Until
 * then such a post sells under its title and without a price. Name, price per piece (may stay empty for now)
 * and, when the post offers several kinds, the variants a comment chooses from. The post's lines in open
 * orders take the new name and price, and the clear comments under the post go into their people's orders.
 */
export async function saveFbHandProduct(postId: number, _prev: FbHandProductState, formData: FormData): Promise<FbHandProductState> {
  await assertAdmin();
  const name = String(formData.get("name") ?? "").replace(/\s+/g, " ").trim();
  const rawPrice = String(formData.get("price") ?? "").trim();
  const price = rawPrice ? parseEuro(rawPrice) : null;
  const { options, optionPrices } = parseVariantLines(String(formData.get("options") ?? ""));
  const fieldErrors: Record<string, string> = {};
  if (name.length < 2 || name.length > 120) fieldErrors.name = "Напиши името на продукта (до 120 знака).";
  if (rawPrice && (price === null || price <= 0)) fieldErrors.price = "Напиши цената за брой, напр. 12,50, или остави полето празно.";
  if (options.length === 1) fieldErrors.options = "Един вариант не е избор: остави полето празно или напиши поне два.";
  if (Object.keys(fieldErrors).length > 0) return { error: "Провери отбелязаните полета.", fieldErrors };

  const [post] = await db.select({ id: fbPosts.id, productId: fbPosts.productId }).from(fbPosts).where(eq(fbPosts.id, postId)).limit(1);
  if (!post) return { error: "Постът не е намерен." };
  if (post.productId) return { error: "Постът вече е свързан с продукт от сайта." };
  await db.update(fbPosts).set({ productName: name, price, options, optionPrices }).where(eq(fbPosts.id, postId));
  const { lines } = await refreshPostLines(postId);
  const { ordered } = await autoOrderClaims(postId);
  refresh();
  return { ok: true, ordered, updated: lines };
}

export type FbSupplyState = { ok?: boolean; message?: string; error?: string } | undefined;

const pieces = (n: number) => `${n} бр`;
const ordersWord = (n: number) => `${n} ${n === 1 ? "поръчка" : "поръчки"}`;

/** What became of the orders after goods came: how many are ready now and how many have only part of theirs. */
async function afterArrival(result: { complete: number[]; partial: number }) {
  const ready = await readyWhenComplete(result.complete);
  const waitingCourier = result.complete.length - ready;
  return [
    ready ? `${ordersWord(ready)} ${ready === 1 ? "стана готова" : "станаха готови"} за взимане (съобщенията тръгват).` : "",
    waitingCourier ? `${ordersWord(waitingCourier)} с доставка с куриер ${waitingCourier === 1 ? "има" : "имат"} всичко: изпрати ги.` : "",
    result.partial ? `${ordersWord(result.partial)} ${result.partial === 1 ? "е" : "са"} пристигнали частично.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * Админ → От Facebook, "Колко да се поръча": "Поръчах" (this many were ordered from the supplier) or "В магазина са"
 * (this many are on the shelf already) for one product and colour.
 */
export async function supplyGoods(_prev: FbSupplyState, formData: FormData): Promise<FbSupplyState> {
  await assertAdmin();
  const goods = parseGoodsKey(String(formData.get("goods") ?? ""));
  const qty = Math.floor(Number(formData.get("qty") ?? 0));
  if (!goods) return { error: "Продуктът не е намерен." };
  if (!Number.isInteger(qty) || qty < 1 || qty > 9999) return { error: "Въведи брой." };
  if (formData.get("do") === "inshop") {
    const result = await goodsInShop(goods, qty);
    refresh();
    return { ok: true, message: `${pieces(result.pieces)} са отбелязани в магазина. ${await afterArrival(result)}`.trim() };
  }
  const result = await orderFromSupplier(goods, qty);
  refresh();
  return { ok: true, message: `Записано: поръчани ${pieces(qty)}.${result.spare ? ` ${pieces(result.spare)} над заявените остават за следващите коментари.` : ""}` };
}

/** "На път" → "Пристигна": how many of a supplier order really came. */
export async function supplierOrderArrived(id: number, _prev: FbSupplyState, formData: FormData): Promise<FbSupplyState> {
  await assertAdmin();
  const received = Math.floor(Number(formData.get("received") ?? -1));
  if (!Number.isInteger(received) || received < 0 || received > 9999) return { error: "Въведи колко бройки пристигнаха." };
  const result = await receiveSupplierOrder(id, received);
  if (!result) return { error: "Тази доставка вече е отбелязана." };
  if (result.toStock) updateTag(CATALOG_TAG);
  refresh();
  return {
    ok: true,
    message: [
      `Пристигнаха ${pieces(received)}.`,
      await afterArrival(result),
      result.backToWaiting ? `${pieces(result.backToWaiting)} не дойдоха и пак чакат поръчка.` : "",
      result.toStock ? `${pieces(result.toStock)} в повече отидоха в наличността на сайта.` : "",
    ]
      .filter(Boolean)
      .join(" "),
  };
}

export type LineArrivedResult = { ok: true; at: number; message: string; final: boolean } | { ok: false; error: string };

/**
 * The order page's „Пристигна“ on one product of an order from the group: it is in the shop now. When nothing else
 * is missing, a pickup order becomes „Готова за взимане“ (the customer gets the message), like any other arrival.
 */
export async function markLineArrived(lineId: number): Promise<LineArrivedResult> {
  await assertAdmin();
  const result = await lineArrived(lineId);
  if (!result) return { ok: false, error: "Този продукт вече е отбелязан, или поръчката вече не чака стока." };
  const ready = await readyWhenComplete(result.complete);
  refresh();
  const message = ready
    ? "Всичко е тук: поръчката е „Готова за взимане“ и клиентът получава съобщение."
    : result.complete.length
      ? "Всичко е тук: поръчката е с доставка, изпрати я."
      : `Отбелязано, че е в магазина. Поръчката чака още ${pieces(result.left)}.`;
  return { ok: true, at: result.at.getTime(), message, final: result.complete.length > 0 };
}

/**
 * Админ → От Facebook → Постове, „Пиши на всички“ on a post: its product is in the shop, and everybody who has it in
 * an open order is written to that it can be collected (see notifyPostReady). On the post's own page the admin ticks
 * who: `orderIds` are their orders.
 */
export async function notifyPostPeople(postId: number, orderIds?: number[]): Promise<{ ok: boolean; message: string }> {
  await assertAdmin();
  if (!Number.isInteger(postId) || postId < 1) return { ok: false, message: "Постът не е намерен." };
  // From the post's page: only the people ticked there.
  const only = orderIds === undefined ? undefined : Array.isArray(orderIds) ? orderIds.filter((id) => Number.isInteger(id) && id > 0).slice(0, 500) : [];
  if (only && only.length === 0) return { ok: false, message: "Не е избран никой." };
  return { ok: true, message: postReadyMessage(await notifyPostReady([postId], only)) || "Няма отворени поръчки с продукта от този пост." };
}

/** „Постове“ with several posts ticked: the products of all of them are in the shop. One message to each person. */
export async function notifyPostsPeople(postIds: number[]): Promise<{ ok: boolean; message: string }> {
  await assertAdmin();
  const ids = Array.isArray(postIds) ? [...new Set(postIds)].filter((id) => Number.isInteger(id) && id > 0).slice(0, 500) : [];
  if (ids.length === 0) return { ok: false, message: "Не е отбелязан нито един пост." };
  return { ok: true, message: postReadyMessage(await notifyPostReady(ids)) || "Няма отворени поръчки с продуктите от тези постове." };
}

/** What „Пиши, че е за взимане“ did, in words for the admin; the pages show the new state. */
function postReadyMessage(r: PostReadyResult) {
  refresh();
  const people = (n: number) => (n === 1 ? "1 човек" : `${n} души`);
  return [
    r.written ? `Съобщение чака да тръгне към ${people(r.written)}${r.ready ? ` (${ordersWord(r.ready)} ${r.ready === 1 ? "стана" : "станаха"} „Готова за взимане“)` : ""}. Тръгва, щом Chrome с разширението е отворен.` : "",
    r.already ? `На ${people(r.already)} вече е писано.` : "",
    r.noProfile ? `${people(r.noProfile)} ${r.noProfile === 1 ? "няма" : "нямат"} профил във Facebook, на който да се пише: обади се.` : "",
    r.courier ? `${ordersWord(r.courier)} ${r.courier === 1 ? "е" : "са"} с доставка с куриер: продуктът е отбелязан като пристигнал, без съобщение.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** Takes back a „Пристигна“ just pressed by mistake (see lineBack). */
export async function unmarkLineArrived(lineId: number, at: number): Promise<{ ok: boolean }> {
  await assertAdmin();
  const ok = await lineBack(lineId, at);
  refresh();
  return { ok };
}

/** "На път" → "Махни": a supplier order entered by mistake or that will not come; its pieces wait to be ordered again. */
export async function supplierOrderRemoved(id: number): Promise<void> {
  await assertAdmin();
  await removeSupplierOrder(id);
  refresh();
}

/** The order page's "Отдели пристигналото": the part in the shop becomes its own order, ready for pickup. */
export async function separateArrived(orderId: number): Promise<void> {
  await assertAdmin();
  const result = await splitArrivedPart(orderId);
  if (result.ok) redirect(`/admin/porachki/${result.orderId}`);
  refresh();
}

export type FbStatedPricesState ={ ok?: boolean; posts?: number; lines?: number; ordered?: number } | undefined;

/** Админ → От Facebook, "Постове": the prices written in the posts' saved text, taken at once instead of at the script's next run. */
export async function takeFbStatedPrices(): Promise<FbStatedPricesState> {
  await assertAdmin();
  const done = await takeStatedPrices();
  refresh();
  return { ok: true, ...done };
}

/** Админ → От Facebook: the days collecting covers and the wording of the pickup message. */
export async function saveFbOrders(_prev: FbFormState, formData: FormData): Promise<FbFormState> {
  await assertAdmin();
  const message = String(formData.get("message") ?? "").replace(/\r\n/g, "\n").trim();
  if (message.length < 10 || message.length > 1000) return { error: "Напиши съобщението (до 1000 знака).", fieldErrors: { message: "Напиши съобщението (до 1000 знака)." } };
  const postMessage = String(formData.get("postMessage") ?? "").replace(/\r\n/g, "\n").trim();
  if (postMessage.length < 10 || postMessage.length > 1000 || !postMessage.includes("{продукти}"))
    return { error: "Провери съобщението от пост.", fieldErrors: { postMessage: "Напиши съобщението (до 1000 знака) и остави {продукти} в него: там се слагат продуктите и линковете към постовете." } };
  // The days collecting covers: rows of "from" and "to"; a row left empty is not a period.
  const froms = formData.getAll("from").map((v) => String(v).trim());
  const tos = formData.getAll("to").map((v) => String(v).trim());
  const periods: FbPeriod[] = [];
  const wrong = (text: string): FbFormState => ({ error: text, fieldErrors: { periods: text } });
  for (let i = 0; i < froms.length; i++) {
    const from = froms[i];
    const to = tos[i] ?? "";
    if (!from && !to) continue;
    if (!from) return wrong("Избери начална дата за всеки период.");
    if (startOfSofiaDay(from) === null || (to && startOfSofiaDay(to) === null)) return wrong("Избери датите от календара.");
    if (to && to < from) return wrong("Крайната дата не може да е преди началната.");
    periods.push({ from, to: to || null });
  }
  if (periods.length > 30) return wrong("Най-много 30 периода.");
  periods.sort((a, b) => a.from.localeCompare(b.from));
  const skipWords = parseSkipWords(String(formData.get("skipWords") ?? ""));
  // The two switches of the orders are flipped in "Какво прави ботът" (setFbSwitch), not in this form.
  await saveFbOrderSettings({ ...(await getFbOrderSettings()), message, postMessage, periods, skipWords });
  // The comments already saved with such a word leave the lists and the orders now.
  if ((await dropSkippedClaims()).restocked) updateTag(CATALOG_TAG);
  refresh();
  return { ok: true };
}

/**
 * The order page's "Раздели поръчката": the ticked pieces go into a new order of the same customer ("split"),
 * or out of the order and back to stock ("remove").
 */
export async function editOrderItems(orderId: number, _prev: FbFormState, formData: FormData): Promise<FbFormState> {
  await assertAdmin();
  const picks = formData
    .getAll("item")
    .map(Number)
    .filter((id) => Number.isInteger(id) && id > 0)
    .map((itemId) => ({ itemId, qty: Math.floor(Number(formData.get(`qty-${itemId}`) ?? 0)) }));
  if (formData.get("do") === "remove") {
    const result = await removeOrderItems(orderId, picks);
    if (!result.ok) return { error: result.error };
    if (result.restocked) updateTag(CATALOG_TAG);
    refresh();
    return { ok: true };
  }
  const result = await splitOrder(orderId, picks);
  if (!result.ok) return { error: result.error };
  redirect(`/admin/porachki/${result.orderId}`);
}

/** „Изпрати съобщение“ / „Изпрати пак“ on a ready order: the admin asks for the message, so it goes out whatever the switch says. */
export async function sendPickupMessage(orderId: number): Promise<void> {
  await assertAdmin();
  await markOrderReady(orderId, true);
  refresh();
}

/** "Готова за взимане" on a store-pickup order (the message goes by the switch), and taking it back. */
export async function setOrderReady(orderId: number, ready: boolean): Promise<void> {
  await assertAdmin();
  if (ready) await markOrderReady(orderId);
  else await unmarkOrderReady(orderId);
  refresh();
}

/** The wording of the extension's automatic answer (Админ → От Facebook); it is switched on and off by setFbSwitch. */
export async function saveFbAutoReply(_prev: FbFormState, formData: FormData): Promise<FbFormState> {
  await assertAdmin();
  const text = String(formData.get("text") ?? "").replace(/\s+/g, " ").trim();
  if (text.length < 2 || text.length > 200) return { error: "Напиши отговора (до 200 знака).", fieldErrors: { text: "Напиши отговора (до 200 знака)." } };
  await saveFbReplySettings({ ...(await getFbReplySettings()), text });
  refresh();
  return { ok: true };
}

/** Stops (or resumes) reading a post when the extension collects from all posts. */
export async function setFbPostClosed(postId: number, closed: boolean): Promise<void> {
  await assertAdmin();
  await db
    .update(fbPosts)
    .set({ closedAt: closed ? new Date() : null })
    .where(eq(fbPosts.id, postId));
  refresh();
}

export async function deleteFbPost(postId: number): Promise<void> {
  await assertAdmin();
  // Orders already made from the post stay; only the list of comments goes.
  await db.delete(fbPosts).where(eq(fbPosts.id, postId));
  redirect("/admin/facebook");
}

/** Админ → От Facebook, „Спри бота“ / „Пусни бота“ at the top: the bot's main switch (lib/fb-bot.ts). */
export async function pauseFbBot(paused: boolean): Promise<void> {
  await assertAdmin();
  await setFbBotPaused(paused === true);
  refresh();
}

/** Админ → От Facebook, "Какво прави ботът": flips one of the bot's switches; saved at once. */
export async function setFbSwitch(key: FbSwitch, on: boolean): Promise<void> {
  await assertAdmin();
  if (!FB_SWITCHES.includes(key) || typeof on !== "boolean") throw new Error("Unknown switch");
  if (key === "orders") await saveFbOrderSettings({ ...(await getFbOrderSettings()), auto: on });
  else if (key === "overStock") await saveFbOrderSettings({ ...(await getFbOrderSettings()), overStock: on });
  else if (key === "notify") {
    await saveFbOrderSettings({ ...(await getFbOrderSettings()), notify: on });
    // Off: what waits from before the switch does not go out either.
    if (!on) await dropAutomaticMessages();
  }
  else if (key === "reply") await saveFbReplySettings({ ...(await getFbReplySettings()), enabled: on });
  else await saveFbShareSettings({ ...(await getFbShareSettings()), auto: on });
  refresh();
}
