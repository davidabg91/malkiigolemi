import "server-only";
import { and, asc, desc, eq, getTableColumns, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { type FbClaim, fbClaims, fbContacts, fbMessages, type FbPost, fbPosts, type Order, type OrderItem, orderItems, orders, products, settings } from "@/db/schema";
import { availabilityOf, deliveryNote } from "./availability";
import { fbContactKey } from "./fb-contacts";
import { goodsOfLine, type LineBase, openFbOrder, putPieces, stockLeft, takeSpare } from "./fb-supply";
import { choiceIn, hasSkipWord, quantityOf, statedInPost } from "./fb-parse";
import type { FbPeriod } from "./fb-since";
import { savedOffice } from "./courier-offices";
import { quoteShipping } from "./delivery-quote";
import { formatPrice, formatTimestamp, unitPriceFor } from "./format";
import { changeOrderStatus } from "./order-status";
import { orderNumber } from "./orders";
import { choiceWord } from "./product-colors";
import { freeOffersOfProducts, pricedColumns } from "./pricing";
import { notifyAdmins } from "./push";
import { shippingFor, site, STORE } from "./site";
import { moveStock, takeStock } from "./stock";

/**
 * Orders gathered from the Facebook group, one per person: whatever somebody asks for under the posts is added
 * to their one open order (store pickup), which the admin can split, and marks "Готова за взимане" when the
 * goods are in the shop. That mark queues a message the browser extension writes in the person's chat.
 */

type Tx = Parameters<Parameters<(typeof db)["transaction"]>[0]>[0];

export type FbOrderSettings = {
  /** Claims with a clear quantity (and colour or size, where the product has them) go into the person's order by themselves. */
  auto: boolean;
  /**
   * They go in also when the site's stock does not cover them: the goods are ordered from the supplier after the
   * comments are collected, so the stock is taken down to zero and the rest shows in "Колко да се поръча".
   * Off: a claim past the stock waits for a person, as a hand-picked limited batch needs.
   */
  overStock: boolean;
  /** "Готова за взимане" writes to the customer's Facebook chat. Off: the order becomes ready and nobody is written to. */
  notify: boolean;
  /** The message for "Готова за взимане"; {име}, {продукти}, {сума} and {адрес} are filled in. */
  message: string;
  /**
   * The message of „Пиши, че е за взимане“ on a post (or on several ticked ones): each product comes with the link to
   * its post in the group, not to the shop's site. {име}, {продукти}, {сума} and {адрес} are filled in.
   */
  postMessage: string;
  /**
   * The days collecting covers: posts published outside these periods are left alone when the script goes
   * through the group, because their orders were taken by hand. No periods collects from every post.
   */
  periods: FbPeriod[];
  /**
   * Words that make a comment never an order: the word people write to enter a giveaway ("Коледа"). Such a comment
   * is not shown for approval either.
   */
  skipWords: string[];
};

export const DEFAULT_FB_ORDERS: FbOrderSettings = {
  auto: true,
  // The owner asked on 2026-11-30 that clear comments go in even when the site shows no stock.
  overStock: true,
  notify: true,
  // The owner asked on this day for only the posts from then on: the earlier ones were already written down by hand.
  periods: [{ from: "2026-11-18", to: null }],
  // The owner said on 2026-12-10 that "Коледа" is the entry word of the group's giveaway post, never an order.
  skipWords: ["коледа"],
  message:
    "Здравейте, {име}! Пристигнаха продуктите от Вашата поръчка:\n{продукти}\nОбщо: {сума}\nВижте поръчката си тук: {линк}\nМоже да я вземете от магазина ({адрес}) или на същия линк да оставите данни за доставка с куриер.\nРаботно време: Вторник - Петък / 11:30-18:30ч\nБлагодарим Ви!",
  // The owner asked on 2026-12-14 that a message sent from a post links to the post in the group instead of the site.
  postMessage: "Здравейте, {име}! В магазина Ви чакат:\n{продукти}\nОбщо: {сума}\nАдрес: {адрес}\nРаботно време: Вторник - Петък / 11:30-18:30ч\nБлагодарим Ви!",
};

/** The wordings the shop was given before (without the order's link, then without the opening hours): one that was never changed gets the current one. */
const EARLIER_MESSAGES = [
  "Здравейте, {име}! Поръчката Ви е в магазина и може да я вземете:\n{продукти}\nОбщо: {сума}\nАдрес: {адрес}\nБлагодарим Ви!",
  "Здравейте, {име}! Пристигнаха продуктите от Вашата поръчка:\n{продукти}\nОбщо: {сума}\nВижте поръчката си тук: {линк}\nМоже да я вземете от магазина ({адрес}) или на същия линк да оставите данни за доставка с куриер.\nБлагодарим Ви!",
];

const KEY = "fb_orders";

export async function getFbOrderSettings(): Promise<FbOrderSettings> {
  const [row] = await db.select().from(settings).where(eq(settings.key, KEY)).limit(1);
  if (!row) return { ...DEFAULT_FB_ORDERS };
  try {
    const raw = JSON.parse(row.value) as Partial<FbOrderSettings> & { since?: string | null };
    // Saved before there were periods: one day collecting started on, or none.
    const periods = Array.isArray(raw.periods) ? raw.periods : "since" in raw ? (raw.since ? [{ from: raw.since, to: null }] : []) : DEFAULT_FB_ORDERS.periods;
    const saved: FbOrderSettings = {
      auto: raw.auto ?? DEFAULT_FB_ORDERS.auto,
      overStock: raw.overStock ?? DEFAULT_FB_ORDERS.overStock,
      notify: raw.notify ?? DEFAULT_FB_ORDERS.notify,
      message: raw.message ?? DEFAULT_FB_ORDERS.message,
      postMessage: raw.postMessage ?? DEFAULT_FB_ORDERS.postMessage,
      periods,
      skipWords: Array.isArray(raw.skipWords) ? raw.skipWords.filter((w): w is string => typeof w === "string") : DEFAULT_FB_ORDERS.skipWords,
    };
    return EARLIER_MESSAGES.includes(saved.message.replace(/\r\n/g, "\n").trim()) ? { ...saved, message: DEFAULT_FB_ORDERS.message } : saved;
  } catch {
    return { ...DEFAULT_FB_ORDERS };
  }
}

export async function saveFbOrderSettings(value: FbOrderSettings) {
  const json = JSON.stringify(value);
  await db
    .insert(settings)
    .values({ key: KEY, value: json })
    .onConflictDoUpdate({ target: settings.key, set: { value: json, updatedAt: new Date() } });
}

/** An order can still be changed (items added, split, removed) while it is new or confirmed and not sent anywhere. */
const OPEN = ["new", "confirmed"] as const;
export const isEditableOrder = (o: Pick<Order, "status" | "trackingNumber" | "payment" | "discount">) =>
  (OPEN as readonly string[]).includes(o.status) && !o.trackingNumber && o.payment !== "card" && o.discount === 0;

/** Adds the lines up again after items were added, moved or removed. */
async function recalc(tx: Tx, orderId: number) {
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order) return;
  const lines = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  const subtotal = lines.reduce((sum, l) => sum + l.price * l.qty, 0);
  // A product that ships free makes the order's delivery free with its courier when paid by card, as in the shop's checkout.
  const free = await freeOffersOfProducts(lines.map((l) => l.productId), tx);
  const shipping = lines.length === 0 ? 0 : shippingFor(order.delivery, subtotal, order.courier, free, order.payment);
  await tx
    .update(orders)
    .set({ subtotal, shipping, total: Math.max(0, subtotal + shipping - order.discount) })
    .where(eq(orders.id, orderId));
}

/**
 * The order this person's next item goes into: gathered from Facebook, still open, not yet marked as waiting
 * in the shop. The oldest one, so after a split the original keeps collecting. The profile's number decides
 * when both sides have it (two people can share a name); otherwise the name does.
 */
async function openOrderFor(tx: Tx, who: { key: string; userId: string | null }) {
  const rows = await tx
    .select()
    .from(orders)
    .where(
      and(
        eq(orders.source, "facebook"),
        isNull(orders.readyAt),
        inArray(orders.status, [...OPEN]),
        isNull(orders.trackingNumber),
        who.userId ? or(eq(orders.fbName, who.key), eq(orders.fbUserId, who.userId)) : eq(orders.fbName, who.key),
      ),
    )
    .orderBy(asc(orders.id));
  return rows.find((o) => (o.fbUserId && who.userId ? o.fbUserId === who.userId : o.fbName === who.key)) ?? null;
}

/** What a comment under the post chooses from: the shop product's colours or sizes, or the variants typed in with a hand-typed product. */
export const choicesOf = (post: Pick<FbPost, "productId" | "options">, product: { colorOptions: string[] } | undefined): string[] =>
  post.productId ? (product?.colorOptions ?? []) : (post.options ?? []);

/**
 * The price per piece of a post without a product from the site: its variant's own price ("150 × 220 см" at 7 €),
 * else the post's price, else nothing yet (0).
 */
export function postPrice(post: Pick<FbPost, "price" | "options" | "optionPrices">, color: string | null): number {
  const index = color ? (post.options ?? []).indexOf(color) : -1;
  return (index >= 0 ? post.optionPrices?.[index] : null) ?? post.price ?? 0;
}

/** Whether a post without a product from the site has any price at all: its own, or its variants'. */
export const postHasPrice = (post: Pick<FbPost, "price" | "optionPrices">) => post.price != null || (post.optionPrices ?? []).some((p) => p != null && p > 0);

/**
 * What a post without a product from the site sells for, in words: "14,99 €", or each variant with its price
 * ("120 × 160 см 5,00 € · 150 × 220 см 7,00 €"); variants without prices of their own are listed after the price.
 * Null while there is no price at all.
 */
export function postPriceText(post: Pick<FbPost, "price" | "options" | "optionPrices">): string | null {
  if (!postHasPrice(post)) return null;
  const options = post.options ?? [];
  if ((post.optionPrices ?? []).some((p) => p != null)) return options.map((o, i) => `${o} ${post.optionPrices[i] != null || post.price != null ? formatPrice(postPrice(post, o)) : "без цена"}`).join(" · ");
  return `${formatPrice(post.price ?? 0)}${options.length ? ` · ${options.join(", ")}` : ""}`;
}

/** The form's starting values for a post without a product from the site: what the admin set, else what the post's text states. */
export function postFormValues(post: Pick<FbPost, "price" | "options" | "optionPrices" | "text">) {
  const own = { price: post.price, options: post.options ?? [], optionPrices: post.optionPrices ?? [] };
  return !postHasPrice(post) && own.options.length === 0 ? (statedInPost(post.text) ?? own) : own;
}

/** A post without a product from the site whose text states a price the post has not taken yet (nothing typed in by the admin). */
export const priceWaitsInText = (post: Pick<FbPost, "productId" | "price" | "options" | "optionPrices" | "text">) =>
  !post.productId && !postHasPrice(post) && (post.options ?? []).length === 0 && statedInPost(post.text) !== null;

/**
 * Gives every post without a product from the site the price (or variants with prices) its saved text states,
 * where the admin typed nothing, as the script does when it reads the post again; then its open orders take
 * them and the clear comments still waiting go in.
 */
export async function takeStatedPrices(): Promise<{ posts: number; lines: number; ordered: number }> {
  const candidates = await db.select().from(fbPosts).where(isNull(fbPosts.productId));
  const done = { posts: 0, lines: 0, ordered: 0 };
  for (const post of candidates) {
    if (!priceWaitsInText(post)) continue;
    const stated = statedInPost(post.text)!;
    // Only while it is still without a price, so a price typed meanwhile is not overwritten.
    const taken = await db
      .update(fbPosts)
      .set(stated)
      .where(and(eq(fbPosts.id, post.id), isNull(fbPosts.productId), isNull(fbPosts.price)))
      .returning({ id: fbPosts.id });
    if (taken.length === 0) continue;
    done.posts++;
    done.lines += (await refreshPostLines(post.id)).lines;
    done.ordered += (await autoOrderClaims(post.id)).ordered;
  }
  return done;
}

type PricedProduct = Awaited<ReturnType<typeof pricedProduct>>;
const pricedProduct = async (id: number) =>
  (
    await db
      .select({ ...getTableColumns(products), ...pricedColumns })
      .from(products)
      .where(eq(products.id, id))
      .limit(1)
  )[0];

/**
 * Puts one claim into its person's open order (making the order when there is none) and takes the stock.
 * Throws "ALREADY_DONE" when the claim is no longer waiting and "OUT_OF_STOCK" when the goods ran out meanwhile.
 */
async function addClaimToOrder(
  tx: Tx,
  claim: FbClaim,
  post: FbPost,
  product: PricedProduct | undefined,
  take: {
    qty: number;
    color: string | null;
    /** An admin adds it: a comment the script had left out is fine too. */
    byHand: boolean;
    /** Stock may run short: it goes down to what the shop has, never below zero. */
    overStock: boolean;
  },
) {
  const { qty, color, byHand } = take;
  // Claim it first and only while still waiting, so two readings at once cannot add it twice.
  const taken = await tx
    .update(fbClaims)
    .set({ status: "ordered", qty, orderedBy: byHand ? "hand" : "auto", skipReason: null })
    .where(and(eq(fbClaims.id, claim.id), byHand ? inArray(fbClaims.status, ["pending", "rejected"]) : eq(fbClaims.status, "pending")))
    .returning({ id: fbClaims.id });
  if (taken.length === 0) throw new Error("ALREADY_DONE");

  const key = fbContactKey(claim.name);
  let order = await openOrderFor(tx, { key, userId: claim.fbUserId });
  if (!order) {
    // The phone and e-mail this name used last time, when the admin once filled them in.
    const [contact] = await tx.select().from(fbContacts).where(eq(fbContacts.key, key)).limit(1);
    [order] = await tx
      .insert(orders)
      .values({
        number: orderNumber(),
        name: claim.name,
        phone: contact?.phone ?? "",
        email: contact?.email ?? "",
        delivery: "store",
        city: STORE.city,
        address: STORE.address,
        note: "Събрана от коментарите във Facebook групата.",
        subtotal: 0,
        shipping: 0,
        total: 0,
        status: "confirmed",
        source: "facebook",
        fbName: key,
        fbUserId: claim.fbUserId,
      })
      .returning();
  } else if (!order.fbUserId && claim.fbUserId) {
    await tx.update(orders).set({ fbUserId: claim.fbUserId }).where(eq(orders.id, order.id));
  }

  // A post without a product from the site sells under its own name (the post's title until the admin types
  // another) and its own price, none until the admin types it.
  const price = product ? unitPriceFor(product, qty, color) : postPrice(post, color);
  const name = product ? `${product.name} ${product.unit}`.trim() : post.productName;
  const base: LineBase = { productId: product?.id ?? null, name, sku: product?.sku ?? "FB", price, color, deliveryTime: product ? deliveryNote(product) : null, fbPostId: post.id };
  // The site's stock covers what it can (never below zero); the rest is ordered from the supplier after collecting.
  let fromStock = 0;
  if (product) {
    const have = Math.min(qty, await stockLeft(tx, product.id, color));
    if (have > 0 && (await takeStock(tx, product, have, color)) !== null) fromStock = have;
    if (fromStock < qty && !byHand && !take.overStock) throw new Error("OUT_OF_STOCK");
  }
  // On the shelf now: only stock of a product the shop keeps ("Налично"); one ordered in per customer is not there yet.
  const onShelf = product && availabilityOf(product) === "available" ? fromStock : 0;
  await putPieces(tx, order.id, base, onShelf, { arrivedAt: new Date() });
  // The rest comes with goods already ordered from the supplier, when more were ordered than asked for, or waits to be ordered.
  let rest = qty - onShelf;
  for (const { supplierOrderId, n } of await takeSpare(tx, goodsOfLine(base), rest)) {
    await putPieces(tx, order.id, base, n, { supplierOrderId });
    rest -= n;
  }
  await putPieces(tx, order.id, base, rest, {});
  await tx.update(fbClaims).set({ orderId: order.id }).where(eq(fbClaims.id, claim.id));
  await recalc(tx, order.id);
  return order.id;
}

/**
 * Goes through a post's waiting claims in the order they were written and puts each into its person's order.
 * Only what needs no person to look at it: the quantity was read with certainty, the comment names one of the product's colours or sizes when it
 * has them ("1 бр голяма"), and the stock covers it unless the shop adds past it (`overStock`). The rest stay
 * waiting for the admin. A post without a product from the site sells under its own name: its title until the
 * admin types another, and no price until the admin types one (see `refreshPostLines`).
 * Returns how many claims became order lines, and whether stock was taken.
 */
export async function autoOrderClaims(postId: number): Promise<{ ordered: number; stockChanged: boolean }> {
  const none = { ordered: 0, stockChanged: false };
  const settings = await getFbOrderSettings();
  if (!settings.auto) return none;
  const [post] = await db.select().from(fbPosts).where(eq(fbPosts.id, postId)).limit(1);
  if (!post || post.closedAt) return none;
  const product = post.productId ? await pricedProduct(post.productId) : undefined;
  // The post's product was deleted from the site: a person decides what these comments are now.
  if (post.productId && !product) return none;
  const choices = choicesOf(post, product);

  const waiting = await db
    .select()
    .from(fbClaims)
    .where(and(eq(fbClaims.postId, postId), eq(fbClaims.status, "pending")))
    .orderBy(asc(fbClaims.id));
  let ordered = 0;
  for (const claim of waiting) {
    // Read again: what the script understands may have grown since the comment came in.
    const color = choices.length > 0 ? choiceIn(choices, claim.comment) : null;
    if (choices.length > 0 && !color) continue;
    const read = quantityOf(claim.comment, color);
    if (!read.sure) continue;
    try {
      await db.transaction((tx) => addClaimToOrder(tx, claim, post, product, { qty: read.qty, color, byHand: false, overStock: settings.overStock }));
      ordered++;
    } catch (e) {
      // Out of stock or taken by another reading: it stays (or is already) where it should be.
      if (!(e instanceof Error) || !["OUT_OF_STOCK", "ALREADY_DONE"].includes(e.message)) console.error("auto order from claim failed", claim.id, e);
    }
  }
  return { ordered, stockChanged: ordered > 0 && Boolean(product) };
}

/**
 * Bumped whenever the reading of comments (lib/fb-parse.ts) learns something: the comments already saved are then
 * read once more, see `rereadFbClaims`.
 */
const READING_VERSION = 3;

/**
 * Comments with one of the shop's "never an order" words (a giveaway's entry word) leave the lists: the ones
 * waiting or not made out are put aside without a person looking, and the ones the script put into an order by
 * itself come out of it (the pieces go back to stock; an order left empty is cancelled). Comments an admin added
 * by hand stay, and so do orders that can no longer be changed (sent, paid by card).
 */
export async function dropSkippedClaims(): Promise<{ dropped: number; removed: number; restocked: boolean }> {
  const done = { dropped: 0, removed: 0, restocked: false };
  const { skipWords } = await getFbOrderSettings();
  if (skipWords.length === 0) return done;
  const rows = await db
    .select({ id: fbClaims.id, comment: fbClaims.comment, status: fbClaims.status, postId: fbClaims.postId, orderId: fbClaims.orderId, qty: fbClaims.qty })
    .from(fbClaims)
    .where(or(eq(fbClaims.status, "pending"), and(eq(fbClaims.status, "rejected"), eq(fbClaims.skipReason, "unclear")), and(eq(fbClaims.status, "ordered"), eq(fbClaims.orderedBy, "auto"))));
  for (const claim of rows) {
    if (!hasSkipWord(claim.comment, skipWords)) continue;
    if (claim.status === "ordered") {
      if (claim.orderId == null) continue;
      const lines = await db
        .select()
        .from(orderItems)
        .where(and(eq(orderItems.orderId, claim.orderId), eq(orderItems.fbPostId, claim.postId)));
      // The pieces not in the shop yet go first.
      lines.sort((a, b) => Number(Boolean(a.arrivedAt)) - Number(Boolean(b.arrivedAt)));
      const picks: ItemPick[] = [];
      let left = claim.qty;
      for (const line of lines) {
        const n = Math.min(left, line.qty);
        if (n > 0) picks.push({ itemId: line.id, qty: n });
        left -= n;
      }
      if (picks.length > 0) {
        const out = await removeOrderItems(claim.orderId, picks);
        if (!out.ok) continue;
        done.restocked = done.restocked || Boolean(out.restocked);
      }
      done.removed++;
    }
    await db.update(fbClaims).set({ status: "rejected", skipReason: "word", orderId: null, orderedBy: null }).where(eq(fbClaims.id, claim.id));
    done.dropped++;
  }
  return done;
}

/** The colours or sizes a saved post's comments choose from. */
export const choicesOfPost = async (post: Pick<FbPost, "productId" | "options">) => choicesOf(post, post.productId ? await pricedProduct(post.productId) : undefined);
const READING_KEY = "fb_reading";

/**
 * The reading of comments has grown since the saved comments came in: the ones it could not make out ("+1", "Една
 * зелена правоъгълна") are read again and, when they are an order now, wait as the others do; then every open post
 * with waiting comments has the clear ones put into orders. Runs once per version of the reading, when the extension
 * asks for the posts. Comments an admin dismissed stay dismissed.
 */
export async function rereadFbClaims() {
  const [row] = await db.select().from(settings).where(eq(settings.key, READING_KEY)).limit(1);
  if (row?.value === String(READING_VERSION)) return;
  // Marked first: two runs at once do not both go through everything.
  await db
    .insert(settings)
    .values({ key: READING_KEY, value: String(READING_VERSION) })
    .onConflictDoUpdate({ target: settings.key, set: { value: String(READING_VERSION), updatedAt: new Date() } });

  // First what is never an order, so it is neither read again nor put into one.
  let stockChanged = (await dropSkippedClaims()).restocked;

  const unclear = await db
    .select({ claim: fbClaims, post: fbPosts })
    .from(fbClaims)
    .innerJoin(fbPosts, eq(fbPosts.id, fbClaims.postId))
    .where(and(eq(fbClaims.status, "rejected"), eq(fbClaims.skipReason, "unclear"), isNull(fbPosts.closedAt)));
  const productOf = new Map<number, Awaited<ReturnType<typeof pricedProduct>>>();
  for (const { claim, post } of unclear) {
    if (post.productId && !productOf.has(post.productId)) productOf.set(post.productId, await pricedProduct(post.productId));
    const choices = choicesOf(post, post.productId ? productOf.get(post.productId) : undefined);
    const { qty } = quantityOf(claim.comment, choices.length > 0 ? choiceIn(choices, claim.comment) : null);
    if (qty > 0) await db.update(fbClaims).set({ status: "pending", skipReason: null, qty }).where(and(eq(fbClaims.id, claim.id), eq(fbClaims.status, "rejected")));
  }
  const waiting = await db
    .selectDistinct({ postId: fbClaims.postId })
    .from(fbClaims)
    .innerJoin(fbPosts, eq(fbPosts.id, fbClaims.postId))
    .where(and(eq(fbClaims.status, "pending"), isNull(fbPosts.closedAt)));
  for (const { postId } of waiting) stockChanged = (await autoOrderClaims(postId)).stockChanged || stockChanged;
  return stockChanged;
}

/**
 * Brings the post's lines in open orders in step with the post, after the admin named its product: a product
 * from the site picked for it (the lines become that product, priced by the site and taken from its stock), or
 * a name and price (or variants with their prices) typed in for it or read from the post. Lines of orders
 * already marked "Готова за взимане" are left alone: their
 * customer has been told the sum. A product sold in colours is not put on lines that do not say which colour.
 * Returns how many lines changed.
 */
export async function refreshPostLines(postId: number): Promise<{ lines: number; stockChanged: boolean }> {
  const [post] = await db.select().from(fbPosts).where(eq(fbPosts.id, postId)).limit(1);
  if (!post) return { lines: 0, stockChanged: false };
  const product = post.productId ? await pricedProduct(post.productId) : undefined;
  if (post.productId && (!product || product.colorOptions.length > 0)) return { lines: 0, stockChanged: false };

  return db.transaction(async (tx) => {
    const rows = await tx
      .select({ line: orderItems, order: orders })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(and(eq(orderItems.fbPostId, postId), isNull(orderItems.productId), isNull(orders.readyAt)));
    const touched = new Set<number>();
    let changed = 0;
    let stockChanged = false;
    // Variants known now for an order whose lines of the post were taken without one: rebuilt from what each of
    // its comments under the post asks for ("1 бр 120/160" → "120 × 160 см" at its own price). Only when every
    // comment names one and they add up to the pieces in the order (a split order or a hand-picked colour is left as it is).
    const rebuilt = new Set<number>();
    if (!product && post.options.length > 0) {
      const byOrder = new Map<number, OrderItem[]>();
      for (const { line, order } of rows) if (isEditableOrder(order)) byOrder.set(order.id, [...(byOrder.get(order.id) ?? []), line]);
      for (const [orderId, lines] of byOrder) {
        // Lines already ordered from the supplier or in the shop keep what they are.
        if (!lines.some((l) => l.color == null) || lines.some((l) => l.supplierOrderId != null || l.arrivedAt != null)) continue;
        const claims = await tx
          .select({ comment: fbClaims.comment, qty: fbClaims.qty })
          .from(fbClaims)
          .where(and(eq(fbClaims.postId, post.id), eq(fbClaims.orderId, orderId), eq(fbClaims.status, "ordered")));
        const picks = claims.map((c) => ({ variant: choiceIn(post.options, c.comment), qty: c.qty }));
        const pieces = (list: { qty: number }[]) => list.reduce((sum, x) => sum + x.qty, 0);
        if (picks.length === 0 || picks.some((p) => !p.variant) || pieces(picks) !== pieces(lines)) continue;
        await tx.delete(orderItems).where(inArray(orderItems.id, lines.map((l) => l.id)));
        const qtyOf = new Map<string, number>();
        for (const p of picks) qtyOf.set(p.variant!, (qtyOf.get(p.variant!) ?? 0) + p.qty);
        for (const [variant, qty] of qtyOf) {
          await tx.insert(orderItems).values({ orderId, productId: null, name: post.productName, sku: lines[0].sku, price: postPrice(post, variant), qty, color: variant, deliveryTime: null, fbPostId: post.id });
        }
        rebuilt.add(orderId);
        touched.add(orderId);
        changed += lines.length;
      }
    }
    for (const { line, order } of rows) {
      if (!isEditableOrder(order) || rebuilt.has(order.id)) continue;
      if (product) {
        // Picked by the admin for goods already promised: as when adding by hand, stock goes down to what there is.
        const took = (await takeStock(tx, product, line.qty, null)) !== null;
        if (!took) await moveStock(tx, product.id, -line.qty, null);
        // Taken from the shelf of a product the shop keeps: those pieces are in the shop now.
        const onShelf = took && availabilityOf(product) === "available" && !line.arrivedAt && !line.supplierOrderId;
        await tx
          .update(orderItems)
          .set({
            productId: product.id,
            name: `${product.name} ${product.unit}`.trim(),
            sku: product.sku,
            price: unitPriceFor(product, line.qty, null),
            deliveryTime: deliveryNote(product),
            ...(onShelf ? { arrivedAt: new Date() } : {}),
          })
          .where(eq(orderItems.id, line.id));
        stockChanged = true;
      } else {
        const price = postPrice(post, line.color);
        if (line.name === post.productName && line.price === price) continue;
        await tx
          .update(orderItems)
          .set({ name: post.productName, price })
          .where(eq(orderItems.id, line.id));
      }
      touched.add(order.id);
      changed++;
    }
    for (const id of touched) await recalc(tx, id);
    return { lines: changed, stockChanged };
  });
}

/**
 * An admin puts a comment into its person's order by hand: one the script was not sure about, or one it did not
 * take for an order at all. `color` is needed for a product sold in several colours.
 */
export async function addClaimByHand(claimId: number, qty: number, color: string | null): Promise<{ ok: true; orderId: number; stockChanged: boolean } | { ok: false; error: string; field?: "qty" | "color" }> {
  const [claim] = await db.select().from(fbClaims).where(eq(fbClaims.id, claimId)).limit(1);
  if (!claim) return { ok: false, error: "Коментарът не е намерен." };
  if (claim.status === "ordered") return { ok: false, error: "Този коментар вече е в поръчка." };
  if (!Number.isInteger(qty) || qty < 1 || qty > 99) return { ok: false, error: "Въведи брой от 1 до 99.", field: "qty" };
  const [post] = await db.select().from(fbPosts).where(eq(fbPosts.id, claim.postId)).limit(1);
  if (!post) return { ok: false, error: "Постът не е намерен." };
  const product = post.productId ? await pricedProduct(post.productId) : undefined;
  if (post.productId && !product) return { ok: false, error: "Продуктът на поста е изтрит от сайта. Избери друг на страницата на поста." };
  const choices = choicesOf(post, product);
  let picked: string | null = null;
  if (choices.length > 0) {
    picked = color && choices.includes(color) ? color : null;
    if (!picked) return { ok: false, error: `Избери ${choiceWord(choices)}.`, field: "color" };
  }
  try {
    const orderId = await db.transaction((tx) => addClaimToOrder(tx, claim, post, product, { qty, color: picked, byHand: true, overStock: true }));
    return { ok: true, orderId, stockChanged: Boolean(product) };
  } catch (e) {
    if (e instanceof Error && e.message === "ALREADY_DONE") return { ok: false, error: "Този коментар вече е обработен." };
    console.error("adding a claim by hand failed", claimId, e);
    return { ok: false, error: "Неуспешно добавяне към поръчката." };
  }
}

export type ItemPick = { itemId: number; qty: number };

/** The picked pieces that really belong to the order, each capped at what its line holds. */
function validPicks(lines: OrderItem[], picks: ItemPick[]) {
  const byId = new Map(lines.map((l) => [l.id, l]));
  const out: { line: OrderItem; qty: number }[] = [];
  for (const p of picks) {
    const line = byId.get(p.itemId);
    if (!line || !Number.isInteger(p.qty) || p.qty < 1) continue;
    byId.delete(p.itemId);
    out.push({ line, qty: Math.min(p.qty, line.qty) });
  }
  return out;
}

export type OrderEditResult = { ok: true; orderId: number } | { ok: false; error: string };

/**
 * Moves the picked pieces into a new order for the same customer (same contact and delivery), e.g. the part of
 * the goods that has arrived. Both orders are added up again. Something must stay in the original.
 */
export async function splitOrder(orderId: number, picks: ItemPick[]): Promise<OrderEditResult> {
  return db.transaction(async (tx) => {
    const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!order) return { ok: false, error: "Поръчката не е намерена." } as const;
    if (!isEditableOrder(order)) return { ok: false, error: "Тази поръчка вече не може да се разделя." } as const;
    const lines = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
    const moving = validPicks(lines, picks);
    const pieces = (list: { qty: number }[]) => list.reduce((sum, l) => sum + l.qty, 0);
    if (moving.length === 0) return { ok: false, error: "Отбележи кои продукти да се отделят." } as const;
    if (pieces(moving) >= pieces(lines)) return { ok: false, error: "Нещо трябва да остане и в тази поръчка." } as const;

    // The same customer, contact and delivery; its own number, sums and state.
    const [fresh] = await tx
      .insert(orders)
      .values({
        number: orderNumber(),
        userId: order.userId,
        name: order.name,
        phone: order.phone,
        email: order.email,
        delivery: order.delivery,
        courier: order.courier,
        officeCode: order.officeCode,
        officeName: order.officeName,
        city: order.city,
        address: order.address,
        note: order.note,
        payment: order.payment,
        subtotal: 0,
        shipping: 0,
        total: 0,
        status: order.status,
        source: order.source,
        pushSubscriptionId: order.pushSubscriptionId,
        fbName: order.fbName,
        fbUserId: order.fbUserId,
      })
      .returning({ id: orders.id });
    for (const { line, qty } of moving) {
      if (qty === line.qty) {
        await tx.update(orderItems).set({ orderId: fresh.id }).where(eq(orderItems.id, line.id));
      } else {
        await tx
          .update(orderItems)
          .set({ qty: line.qty - qty })
          .where(eq(orderItems.id, line.id));
        await tx
          .insert(orderItems)
          .values({
            orderId: fresh.id,
            productId: line.productId,
            name: line.name,
            sku: line.sku,
            price: line.price,
            qty,
            color: line.color,
            deliveryTime: line.deliveryTime,
            fbPostId: line.fbPostId,
            supplierOrderId: line.supplierOrderId,
            arrivedAt: line.arrivedAt,
            notifiedAt: line.notifiedAt,
          });
      }
    }
    await recalc(tx, orderId);
    await recalc(tx, fresh.id);
    return { ok: true, orderId: fresh.id } as const;
  });
}

/**
 * Takes the picked pieces out of the order (the customer gave them up) and returns them to stock.
 * An order left with nothing is cancelled.
 */
export async function removeOrderItems(orderId: number, picks: ItemPick[]): Promise<OrderEditResult & { restocked?: boolean }> {
  const result = await db.transaction(async (tx) => {
    const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!order) return { ok: false, error: "Поръчката не е намерена." } as const;
    if (!isEditableOrder(order)) return { ok: false, error: "От тази поръчка вече не може да се маха." } as const;
    const lines = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
    const removing = validPicks(lines, picks);
    if (removing.length === 0) return { ok: false, error: "Отбележи кои продукти да се махнат." } as const;
    let restocked = false;
    for (const { line, qty } of removing) {
      if (qty === line.qty) await tx.delete(orderItems).where(eq(orderItems.id, line.id));
      else
        await tx
          .update(orderItems)
          .set({ qty: line.qty - qty })
          .where(eq(orderItems.id, line.id));
      if (line.productId != null && (await moveStock(tx, line.productId, qty, line.color)) !== null) restocked = true;
    }
    await recalc(tx, orderId);
    const [{ left }] = await tx.select({ left: sql<number>`count(*)` }).from(orderItems).where(eq(orderItems.orderId, orderId));
    return { ok: true, orderId, restocked, empty: Number(left) === 0 } as const;
  });
  // Nothing left in it: the lines are gone, so cancelling returns no stock a second time.
  if (result.ok && result.empty) await changeOrderStatus(orderId, "cancelled", { note: "Всички продукти са махнати от поръчката." });
  return result;
}

/** The message for "Готова за взимане", with the order's own products in it. */
/** The page anybody with the link can open to see the order, without an account (app/(shop)/porachka/[number]). */
export const publicOrderUrl = (number: string) => `${site.url}/porachka/${encodeURIComponent(number)}`;

export function pickupMessage(template: string, order: Pick<Order, "name" | "total" | "number">, items: Pick<OrderItem, "name" | "qty" | "color">[]) {
  const first = order.name.trim().split(/\s+/)[0] ?? "";
  const list = items.map((i) => `• ${i.name}${i.color ? ` (${i.color})` : ""} × ${i.qty} бр`).join("\n");
  // The link to the order is the point of the message: a wording without it gets it at the end.
  const wording = template.includes("{линк}") ? template : `${template.trimEnd()}\nПоръчката Ви: {линк}`;
  return wording
    .replaceAll("{име}", first)
    .replaceAll("{продукти}", list)
    .replaceAll("{сума}", formatPrice(order.total))
    .replaceAll("{адрес}", STORE.address)
    .replaceAll("{линк}", publicOrderUrl(order.number))
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 1900);
}

/**
 * The message sent from a post („Пиши, че е за взимане“): under each product stands the link to its post in the group,
 * where the person asked for it. `waiting`: other products of the order have not come yet, and the message says so.
 */
export function postPickupMessage(template: string, name: string, items: Pick<OrderItem, "name" | "qty" | "color" | "price" | "fbPostId">[], links: Map<number, string>, waiting: boolean) {
  const linkOf = (i: { fbPostId: number | null }) => (i.fbPostId != null ? links.get(i.fbPostId) : undefined);
  // Things from one post stand together, with its link once.
  const groups = new Map<string, typeof items>();
  for (const i of items) groups.set(linkOf(i) ?? "", [...(groups.get(linkOf(i) ?? "") ?? []), i]);
  const list = (withLinks: boolean) =>
    [...groups]
      .flatMap(([link, of]) => [...of.map((i) => `• ${i.name}${i.color ? ` (${i.color})` : ""} × ${i.qty} бр`), ...(link && withLinks ? [link] : [])])
      .concat(waiting ? ["Останалите продукти от поръчката Ви още се очакват."] : [])
      .join("\n");
  const write = (products: string) =>
    template
      .replaceAll("{име}", name.trim().split(/\s+/)[0] ?? "")
      .replaceAll("{продукти}", products)
      .replaceAll("{сума}", formatPrice(items.reduce((sum, i) => sum + i.price * i.qty, 0)))
      .replaceAll("{адрес}", STORE.address)
      // The links are under the products; the order's link of the other message has no place here.
      .replaceAll("{линк}", "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  const full = write(list(true));
  // Facebook takes so much in one message: a very long order goes without the links rather than cut in the middle of one.
  return full.length <= 1900 ? full : write(list(false)).slice(0, 1900);
}

/**
 * Queues the pickup message for the extension. False when the customer's Facebook profile is not known.
 * `only`: the message is about these lines of the order (the part of it that is in the shop), not about all of it.
 * `byHand`: the admin pressed a button for it, so it goes out whatever the switch of the message says.
 * `fromPost`: the button was on a post, so the message links to the posts in the group (`template` is then `postMessage`).
 */
async function queuePickupMessage(tx: Tx, order: Order, template: string, byHand: boolean, { only, fromPost = false }: { only?: OrderItem[]; fromPost?: boolean } = {}) {
  if (!order.fbUserId) return false;
  const all = await tx.select().from(orderItems).where(eq(orderItems.orderId, order.id));
  const items = only ?? all;
  if (items.length === 0) return false;
  let body: string;
  if (fromPost) {
    const postIds = items.flatMap((i) => i.fbPostId ?? []);
    const posts = postIds.length ? await tx.select({ id: fbPosts.id, url: fbPosts.url }).from(fbPosts).where(inArray(fbPosts.id, postIds)) : [];
    body = postPickupMessage(template, order.name, items, new Map(posts.flatMap((p) => (p.url ? [[p.id, p.url] as const] : []))), items.length < all.length);
  } else body = pickupMessage(template, order, items);
  // The chat is recognised by the person's name on Facebook, which is the one on their comments: the name on
  // the order may since have become the one they gave for the courier.
  const [comment] = await tx.select({ name: fbClaims.name }).from(fbClaims).where(eq(fbClaims.fbUserId, order.fbUserId)).orderBy(desc(fbClaims.id)).limit(1);
  // One waiting message per order: pressing again replaces it with the current products.
  await tx.delete(fbMessages).where(and(eq(fbMessages.orderId, order.id), eq(fbMessages.status, "pending")));
  await tx.insert(fbMessages).values({ orderId: order.id, fbUserId: order.fbUserId, name: comment?.name ?? order.name, body, byHand });
  // Each product the message names is written about from now.
  await tx
    .update(orderItems)
    .set({ notifiedAt: new Date() })
    .where(
      and(
        inArray(
          orderItems.id,
          items.map((i) => i.id),
        ),
        isNull(orderItems.notifiedAt),
      ),
    );
  return true;
}

export type PostReadyResult = {
  /** People a message was queued for. */
  written: number;
  /** Of them, the ones whose whole order is in the shop now: it became "Готова за взимане". */
  ready: number;
  /** People already written about this product. */
  already: number;
  /** Orders without a Facebook profile to write to: the admin calls them. */
  noProfile: number;
  /** Orders that go by courier: nothing to collect, so nobody is written to. */
  courier: number;
};

/**
 * "Пиши на всички" on a post in Админ → От Facebook → Постове: the product of the post is in the shop. Its lines
 * in every open order from the group are marked as arrived, and each person who asked for it under the post gets
 * a message in their Facebook chat (`postMessage`, with the links to the posts): about the whole order when it is all
 * here now, or naming what is here when the order still waits for other products. Every line a message names is stamped
 * (`notifiedAt`), so pressing again writes only to the people not written to yet. `only`: just these orders (the
 * people ticked on the post's page); the others keep waiting, their goods have not come. With several posts (ticked in
 * the list) the goods of all of them are marked first, so a person who waits for more than one gets one message.
 */
export async function notifyPostReady(postIds: number[], only?: number[]): Promise<PostReadyResult> {
  const result: PostReadyResult = { written: 0, ready: 0, already: 0, noProfile: 0, courier: 0 };
  const { postMessage } = await getFbOrderSettings();
  const rows = await db
    .select({ orderId: orderItems.orderId })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(inArray(orderItems.fbPostId, postIds), openFbOrder))
    .orderBy(asc(orders.createdAt));
  for (const orderId of new Set(rows.map((r) => r.orderId))) {
    if (only && !only.includes(orderId)) continue;
    const step = await db.transaction(async (tx) => {
      const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).limit(1);
      if (!order) return "gone" as const;
      // Whole seconds: that is what the column keeps.
      const now = new Date(Math.floor(Date.now() / 1000) * 1000);
      await tx
        .update(orderItems)
        .set({ arrivedAt: now })
        .where(and(eq(orderItems.orderId, orderId), inArray(orderItems.fbPostId, postIds), isNull(orderItems.arrivedAt)));
      const lines = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId)).orderBy(asc(orderItems.id));
      if (order.delivery !== "store") return "courier" as const;
      if (!order.fbUserId) return "noProfile" as const;
      if (lines.filter((l) => l.fbPostId != null && postIds.includes(l.fbPostId)).every((l) => l.notifiedAt)) return "already" as const;
      // Already "Готова за взимане" (and maybe never written to, with the message switched off): the whole order's message.
      if (order.readyAt) return (await queuePickupMessage(tx, order, postMessage, true, { fromPost: true })) ? ("written" as const) : ("noProfile" as const);
      // Everything is here now: it becomes ready below, as when the last product arrives any other way.
      if (lines.every((l) => l.arrivedAt)) return "complete" as const;
      const here = lines.filter((l) => l.arrivedAt);
      return (await queuePickupMessage(tx, order, postMessage, true, { only: here, fromPost: true })) ? ("written" as const) : ("noProfile" as const);
    });
    if (step === "complete") {
      const made = await markOrderReady(orderId, true, true);
      if (made.queued) {
        result.written++;
        result.ready++;
      }
    } else if (step !== "gone") result[step]++;
  }
  return result;
}

/** The open orders from the group with a post's product, oldest first: who they are and where each stands (the post's page). */
export async function postReadyPeople(postId: number) {
  const rows = await db
    .select({ order: { id: orders.id, number: orders.number, name: orders.name, delivery: orders.delivery, fbUserId: orders.fbUserId }, line: orderItems })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(openFbOrder, sql`${orderItems.orderId} in (select ${orderItems.orderId} from ${orderItems} where ${orderItems.fbPostId} = ${postId})`))
    .orderBy(asc(orders.createdAt), asc(orderItems.id));
  const people = new Map<number, { orderId: number; number: string; name: string; qty: number; othersWaiting: number; kind: "write" | "courier" | "noProfile"; arrived: boolean; notifiedAt: number | null }>();
  for (const { order, line } of rows) {
    const p = people.get(order.id) ?? {
      orderId: order.id,
      number: order.number,
      name: order.name,
      qty: 0,
      othersWaiting: 0,
      kind: order.delivery !== "store" ? ("courier" as const) : order.fbUserId ? ("write" as const) : ("noProfile" as const),
      arrived: true,
      // Written to about the product only when every line of it was: the latest of them.
      notifiedAt: 0 as number | null,
    };
    people.set(order.id, p);
    if (line.fbPostId !== postId) {
      if (!line.arrivedAt) p.othersWaiting += line.qty;
      continue;
    }
    p.qty += line.qty;
    if (!line.arrivedAt) p.arrived = false;
    p.notifiedAt = p.notifiedAt == null || !line.notifiedAt ? null : Math.max(p.notifiedAt, line.notifiedAt.getTime());
  }
  return [...people.values()];
}

/**
 * For each post, among the open orders from the group with its product: `people` who can be written to (pickup, with a
 * Facebook profile), how many of them were `written` to about it, and `todo`: orders the button still has work in
 * (somebody to write to, or a line not marked as arrived). `orders` are those orders' ids, `write` the ones of them
 * whose person is still to be written to.
 */
export async function postNotices() {
  const canWrite = sql`${orders.delivery} = 'store' and ${orders.fbUserId} is not null`;
  const ids = (list: string | null) => (list ? list.split(",").map(Number) : []);
  const rows = await db
    .select({
      postId: orderItems.fbPostId,
      name: fbPosts.productName,
      people: sql<number>`count(distinct case when ${canWrite} then ${orderItems.orderId} end)`,
      written: sql<number>`count(distinct case when ${orderItems.notifiedAt} is not null then ${orderItems.orderId} end)`,
      orders: sql<string | null>`group_concat(distinct case when ${orderItems.arrivedAt} is null or (${orderItems.notifiedAt} is null and ${canWrite}) then ${orderItems.orderId} end)`,
      write: sql<string | null>`group_concat(distinct case when ${orderItems.notifiedAt} is null and ${canWrite} then ${orderItems.orderId} end)`,
      last: sql<number | null>`max(${orderItems.notifiedAt})`,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .innerJoin(fbPosts, eq(fbPosts.id, orderItems.fbPostId))
    .where(openFbOrder)
    .groupBy(orderItems.fbPostId);
  return new Map(
    rows.map((r) => {
      const todo = ids(r.orders);
      return [r.postId!, { name: r.name, people: Number(r.people), written: Number(r.written), todo: todo.length, orders: todo, write: ids(r.write), last: r.last ? new Date(Number(r.last) * 1000) : null }];
    }),
  );
}

/** Whether the customer may still say how they want an order gathered from the group: from the shop or by courier. */
export const canChooseDelivery = (o: Pick<Order, "source" | "status" | "trackingNumber" | "payment" | "discount">) => o.source === "facebook" && isEditableOrder(o);

export type DeliveryChoice = { delivery: string; courier: string | null; officeCode: string | null; city: string; address: string; name: string; phone: string };

/**
 * The customer chose, on the order's public page, to take it from the shop or to have it sent: the order gets
 * the delivery, the contact and the delivery price that goes with them, and the shop is told.
 */
export async function chooseOrderDelivery(number: string, choice: DeliveryChoice): Promise<{ ok: true } | { ok: false; error: string; field?: string }> {
  const [order] = await db.select().from(orders).where(eq(orders.number, number)).limit(1);
  if (!order) return { ok: false, error: "Поръчката не е намерена." };
  if (!canChooseDelivery(order)) return { ok: false, error: "Доставката на тази поръчка вече не може да се променя. Обадете ни се." };

  const pickup = choice.delivery === "store";
  const office = savedOffice(choice.delivery, choice.courier, choice.officeCode);
  if ((choice.delivery === "office" || choice.delivery === "box") && !office) return { ok: false, error: "Изберете офис от списъка.", field: "office" };
  const city = pickup ? STORE.city : (office?.city ?? choice.city);
  const address = pickup ? STORE.address : (office?.address ?? choice.address);
  const lines = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
  const subtotal = lines.reduce((sum, l) => sum + l.price * l.qty, 0);
  const free = await freeOffersOfProducts(lines.map((l) => l.productId));
  const { shipping } = await quoteShipping({ delivery: choice.delivery, courier: pickup ? null : choice.courier, officeCode: office?.code, city, payment: "cod", subtotal, free });
  const how = pickup ? "взимане от магазина" : `доставка ${choice.delivery === "address" ? "до адрес" : choice.delivery === "box" ? "до автомат" : "до офис"}`;
  const note = `Клиентът избра ${how} на ${formatTimestamp(new Date())}.`;

  const changed = await db
    .update(orders)
    .set({
      delivery: choice.delivery,
      courier: pickup ? null : choice.courier,
      officeCode: office?.code ?? null,
      officeName: office?.name ?? null,
      city,
      address,
      name: choice.name || order.name,
      phone: choice.phone || order.phone,
      subtotal,
      shipping,
      total: Math.max(0, subtotal + shipping - order.discount),
      note: order.note ? `${order.note}\n${note}` : note,
    })
    // Only while it is still as it was read: not shipped or cancelled in the meantime.
    .where(and(eq(orders.id, order.id), eq(orders.status, order.status), isNull(orders.trackingNumber)))
    .returning({ id: orders.id });
  if (changed.length === 0) return { ok: false, error: "Поръчката току-що се промени. Опитайте отново." };

  // Next time this person orders in the group, their details are known.
  if (order.fbName && choice.phone) {
    const remembered = { name: choice.name || order.name, phone: choice.phone, delivery: choice.delivery, courier: pickup ? null : choice.courier, officeCode: office?.code ?? null, city: pickup ? "" : city, address: choice.delivery === "address" ? address : "", updatedAt: new Date() };
    await db.insert(fbContacts).values({ key: order.fbName, email: "", ...remembered }).onConflictDoUpdate({ target: fbContacts.key, set: remembered });
  }
  await notifyAdmins("order", {
    title: pickup ? `${order.number}: ще се вземе от магазина` : `${order.number}: клиентът иска доставка`,
    body: pickup ? `${order.name} ще вземе поръчката от магазина.` : `${choice.name || order.name} · ${choice.phone} · ${office?.name ?? `${city}, ${address}`}`,
    url: `/admin/porachki/${order.id}`,
    tag: `order-delivery-${order.id}`,
  });
  return { ok: true };
}

/**
 * "Готова за взимане": the goods are in the shop. The order takes no more items from now on, and the customer
 * gets a message in their Facebook chat (through the extension) when their profile is known and the message is switched on.
 */
export async function markOrderReady(orderId: number, always = false, fromPost = false): Promise<{ ok: boolean; queued: boolean }> {
  const { message, postMessage, notify } = await getFbOrderSettings();
  return db.transaction(async (tx) => {
    const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!order || order.delivery !== "store" || !(OPEN as readonly string[]).includes(order.status)) return { ok: false, queued: false };
    if (!order.readyAt) {
      const now = new Date();
      await tx.update(orders).set({ readyAt: now }).where(eq(orders.id, orderId));
      // Ready means the goods are in the shop, also those marked so by hand before their supplier order came.
      await tx
        .update(orderItems)
        .set({ arrivedAt: now })
        .where(and(eq(orderItems.orderId, orderId), isNull(orderItems.arrivedAt)));
    }
    // `always`: the admin asked for the message by hand ("Пиши на всички" on a post, "Изпрати съобщение" on the order), whatever the switch says.
    return { ok: true, queued: (notify || always) && (await queuePickupMessage(tx, order, fromPost ? postMessage : message, always, { fromPost })) };
  });
}

/**
 * Orders whose goods all arrived become "Готова за взимане" by themselves (and their customer gets the message);
 * one sent by courier is left for the admin to send. Returns how many became ready.
 */
export async function readyWhenComplete(orderIds: number[]) {
  let ready = 0;
  for (const id of orderIds) if ((await markOrderReady(id)).ok) ready++;
  return ready;
}

/**
 * The order page's "Отдели пристигналото": the goods of a partly arrived order that are in the shop go into an
 * order of their own, marked "Готова за взимане" (the customer gets the message while it is switched on); the rest keeps waiting.
 */
export async function splitArrivedPart(orderId: number): Promise<OrderEditResult> {
  const lines = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  const arrived = lines.filter((l) => l.arrivedAt);
  if (arrived.length === 0 || arrived.length === lines.length) return { ok: false, error: "Няма какво да се отдели: или нищо не е пристигнало, или всичко е тук." };
  const split = await splitOrder(
    orderId,
    arrived.map((l) => ({ itemId: l.id, qty: l.qty })),
  );
  if (split.ok) await markOrderReady(split.orderId);
  return split;
}

/**
 * The message of "Готова за взимане" is switched off: what the site queued by itself and has not gone out yet is
 * dropped, so nothing is written that the admin did not press a button for. Their products count as not written about.
 */
export async function dropAutomaticMessages() {
  await db.transaction(async (tx) => {
    const dropped = await tx
      .delete(fbMessages)
      .where(and(eq(fbMessages.status, "pending"), eq(fbMessages.byHand, false)))
      .returning({ orderId: fbMessages.orderId, createdAt: fbMessages.createdAt });
    for (const m of dropped)
      await tx
        .update(orderItems)
        .set({ notifiedAt: null })
        .where(and(eq(orderItems.orderId, m.orderId), gte(orderItems.notifiedAt, m.createdAt)));
  });
}

/**
 * The messages waiting for the extension, oldest first, and what it reported back about one. With the message of
 * "Готова за взимане" switched off only the ones asked for by a button are left.
 */
export async function pendingFbMessages(limit = 10) {
  if (!(await getFbOrderSettings()).notify) await dropAutomaticMessages();
  return db.select().from(fbMessages).where(eq(fbMessages.status, "pending")).orderBy(asc(fbMessages.id)).limit(limit);
}

/** The short reason in a stored error ("no-type" from "no-type (focus 0, swaps 2)"), and the details after it. */
export const fbMessageError = (error: string | null) => {
  const [code, detail] = (error ?? "").split(" (");
  return { code, detail: detail ? detail.replace(/\)$/, "") : null };
};

export async function reportFbMessage(id: number, outcome: string, detail?: string) {
  const sent = outcome === "sent";
  // The details are kept after the reason, so a failure on somebody's computer can be understood afterwards.
  const error = `${outcome}${detail ? ` (${detail.replace(/[()]/g, "")})` : ""}`.slice(0, 180);
  await db
    .update(fbMessages)
    .set(sent ? { status: "sent", sentAt: new Date(), error: null } : { status: "failed", error })
    .where(and(eq(fbMessages.id, id), eq(fbMessages.status, "pending")));
}

/** Takes "Готова за взимане" back; a message that has not gone out yet is dropped. */
export async function unmarkOrderReady(orderId: number) {
  await db.transaction(async (tx) => {
    await tx.update(orders).set({ readyAt: null }).where(eq(orders.id, orderId));
    const dropped = await tx
      .delete(fbMessages)
      .where(and(eq(fbMessages.orderId, orderId), eq(fbMessages.status, "pending")))
      .returning({ id: fbMessages.id });
    // The message never went out: its products are not written about after all.
    if (dropped.length > 0) await tx.update(orderItems).set({ notifiedAt: null }).where(eq(orderItems.orderId, orderId));
  });
}
