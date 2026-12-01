import "server-only";
import { and, asc, desc, eq, inArray, lt, or, gt } from "drizzle-orm";
import { db } from "@/db";
import { fbShares, products, settings, type FbShare } from "@/db/schema";
import { stockState } from "./availability";
import { formatPrice } from "./format";
import { pricedColumns } from "./pricing";
import { choiceWord, colorChoices, ownColorPrice } from "./product-colors";
import { absoluteUrl } from "./seo";

/*
 * Products put up as posts in the Facebook group. The admin presses „Публикувай в групата“ on a product (or a new
 * product goes by itself when the switch under Админ → От Facebook is on); the row waits in fb_shares until the
 * browser extension asks for it, writes the post with the product's photo in the admin's own browser, and reports.
 * Meta gives apps no way to post in a group, so the extension is the only way this can happen by itself.
 */

export type FbShareSettings = {
  /** A product created in the admin goes up in the group by itself (the new-product form can still untick it). */
  auto: boolean;
};

export const DEFAULT_FB_SHARE: FbShareSettings = { auto: true };

/**
 * How carefully the extension posts: at least this many minutes between two posts, so a row of new products does
 * not look like spam to Facebook; a post still waiting after `maxWaitHours` is dropped rather than put up days late.
 */
export const FB_SHARE_LIMITS = { gapMinutes: 10, maxWaitHours: 48 };

/** The first version of the browser extension that writes posts. */
export const FB_SHARE_EXTENSION = "1.7.0";

/** Whether an extension of this version (as it last reported itself) can write posts. */
export function extensionCanShare(version: string | null | undefined) {
  if (!version) return false;
  const [a, b] = [version, FB_SHARE_EXTENSION].map((v) => v.split(".").map((n) => Number(n) || 0));
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  return true;
}

/** "posting" with no word from the extension after this long: the post may or may not be up. */
const POSTING_STALE_MS = 15 * 60000;

/** What a failed post's short reason means, for the admin. */
export const FB_SHARE_PROBLEMS: Record<string, string> = {
  "no-composer": "в групата не се отвори полето за нов пост (провери дали профилът във Facebook е член на групата)",
  draft: "в полето за нов пост вече имаше започнат текст, затова не е пипано",
  "no-box": "полето за нов пост не се отвори",
  "no-type": "текстът не влезе в полето",
  "no-focus": "текстът не влезе в полето, докато прозорецът беше скрит",
  "no-photo": "снимката не се качи",
  "photo-failed": "сайтът не даде снимката",
  "no-post-button": "бутонът „Публикуване“ не стана активен",
  "not-posted": "Facebook не публикува поста",
  unsure: "не се разбра дали постът е публикуван: провери групата, преди да опиташ пак",
  timeout: "отне твърде дълго",
  expired: `чака повече от ${FB_SHARE_LIMITS.maxWaitHours} часа и е отказан`,
  hidden: "обявата е скрита от клиенти",
  stopped: "спряно в прозореца на разширението, или Chrome беше затворен",
  offline: "разширението нямаше връзка със сайта",
};

/** A stored reason ("no-type (focus 0, …)") as the admin reads it. */
export function fbShareProblem(error: string | null) {
  if (!error) return "неизвестна причина";
  const code = error.split(" ")[0];
  return FB_SHARE_PROBLEMS[code] ?? error;
}

const KEY = "fb_share";

export async function getFbShareSettings(): Promise<FbShareSettings> {
  const [row] = await db.select().from(settings).where(eq(settings.key, KEY)).limit(1);
  if (!row) return { ...DEFAULT_FB_SHARE };
  try {
    return { ...DEFAULT_FB_SHARE, ...(JSON.parse(row.value) as Partial<FbShareSettings>) };
  } catch {
    return { ...DEFAULT_FB_SHARE };
  }
}

export async function saveFbShareSettings(value: FbShareSettings) {
  const json = JSON.stringify(value);
  await db
    .insert(settings)
    .values({ key: KEY, value: json })
    .onConflictDoUpdate({ target: settings.key, set: { value: json, updatedAt: new Date() } });
}

/** What the post is made of: the product as a customer is charged for it right now. */
const shareColumns = {
  id: products.id,
  slug: products.slug,
  name: products.name,
  description: products.description,
  unit: products.unit,
  image: products.image,
  active: products.active,
  ...pricedColumns,
  colorOptions: products.colorOptions,
  colorStock: products.colorStock,
  colorPrices: products.colorPrices,
  availability: products.availability,
  deliveryTime: products.deliveryTime,
  stock: products.stock,
};

type ShareProduct = {
  slug: string;
  name: string;
  description: string;
  unit: string;
  price: number;
  oldPrice: number | null;
  bulkMinQty: number | null;
  bulkPrice: number | null;
  promoPercent: number | null;
  colorOptions: string[];
  colorStock: number[];
  colorPrices: (number | null)[];
  availability: string;
  deliveryTime: string | null;
  stock: number;
};

export async function shareProduct(id: number) {
  const [row] = await db.select(shareColumns).from(products).where(eq(products.id, id)).limit(1);
  return row ?? null;
}

/** "24,90 €" with an ordinary space: Facebook's field and the extension's check read it the same. */
const money = (cents: number) => formatPrice(cents).replace(/\s/g, " ");

const PLURAL: Record<string, string> = { цвят: "Цветове", размер: "Размери", вариант: "Варианти" };

/**
 * The post as it goes up: the product's name, its description, the price as the shop shows it (with the crossed-out
 * one, colours with prices of their own, the price for quantity), when it can be had, and the link. The link also lets
 * the extension match the post's comments to this product (lib/fb-ingest.ts).
 */
export function shareText(p: ShareProduct) {
  const parts: string[] = [p.name.trim()];
  const about = p.description.replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
  if (about) parts.push(about);

  const facts: string[] = [];
  if (p.unit.trim()) facts.push(`Разфасовка: ${p.unit.trim()}`);
  const priced = { ...p, colors: p.colorOptions };
  const choices = colorChoices({ colors: p.colorOptions, colorStock: p.colorStock, colorPrices: p.colorPrices });
  // The colours there are some of; all of them when none is counted (goods ordered in for the customer).
  const offered = choices.some((c) => c.stock > 0) ? choices.filter((c) => c.stock > 0) : choices;
  const own = offered.map((c) => ({ name: c.name, price: ownColorPrice(priced, c.name) }));
  facts.push(`Цена: ${money(p.price)}${p.oldPrice && p.oldPrice > p.price ? ` (вместо ${money(p.oldPrice)})` : ""}`);
  if (p.bulkMinQty && p.bulkPrice && p.bulkPrice < p.price) facts.push(`При ${p.bulkMinQty} или повече бр.: ${money(p.bulkPrice)} за брой`);
  if (offered.length > 0) {
    const word = PLURAL[choiceWord(p.colorOptions)] ?? "Варианти";
    if (own.some((c) => c.price)) {
      facts.push(`${word}:`);
      for (const c of own) facts.push(`${c.name} – ${money(c.price?.price ?? p.price)}`);
    } else {
      facts.push(`${word}: ${offered.map((c) => c.name).join(", ")}`);
    }
  }
  const state = stockState(p);
  if (state.kind === "delivery" || state.kind === "expected") facts.push(state.label);
  parts.push(facts.join("\n"));

  parts.push(`Поръчай с коментар тук или в сайта:\n${absoluteUrl(`/produkt/${p.slug}`)}`);
  return parts.join("\n\n");
}

/** A post's text as the admin may send it: some words, at most what Facebook takes comfortably. */
export const FB_SHARE_MAX_TEXT = 5000;

/**
 * Puts a product in line for the group. A post of it that already waits takes the new text instead of a second
 * one waiting. Returns an error in words when the product cannot go up.
 */
export async function queueFbShare(productId: number, text: string | null, auto = false): Promise<{ ok: true; id: number } | { error: string }> {
  const product = await shareProduct(productId);
  if (!product) return { error: "Продуктът не е намерен." };
  if (!product.active) return { error: "Обявата е скрита от клиенти: покажи я, преди да я публикуваш в групата." };
  const body = (text ?? shareText(product)).replace(/\r/g, "").trim().slice(0, FB_SHARE_MAX_TEXT);
  if (body.length < 3) return { error: "Напиши текста на поста." };

  const [waiting] = await db
    .select({ id: fbShares.id })
    .from(fbShares)
    .where(and(eq(fbShares.productId, productId), eq(fbShares.status, "pending")))
    .limit(1);
  if (waiting) {
    await db.update(fbShares).set({ text: body, createdAt: new Date() }).where(eq(fbShares.id, waiting.id));
    return { ok: true, id: waiting.id };
  }
  const [row] = await db.insert(fbShares).values({ productId, text: body, auto }).returning({ id: fbShares.id });
  return { ok: true, id: row.id };
}

/** The admin took a waiting post back. Only one the extension has not started on. */
export async function cancelFbShare(id: number) {
  await db.update(fbShares).set({ status: "cancelled" }).where(and(eq(fbShares.id, id), eq(fbShares.status, "pending")));
}

/** Old business: a post the extension went quiet on, and posts that waited too long. */
async function tidyShares(now = Date.now()) {
  await db
    .update(fbShares)
    .set({ status: "failed", error: "unsure" })
    .where(and(eq(fbShares.status, "posting"), lt(fbShares.startedAt, new Date(now - POSTING_STALE_MS))));
  await db
    .update(fbShares)
    .set({ status: "failed", error: "expired" })
    .where(and(eq(fbShares.status, "pending"), lt(fbShares.createdAt, new Date(now - FB_SHARE_LIMITS.maxWaitHours * 3600000))));
}

export type FbShareJob = { id: number; productId: number; name: string; slug: string; text: string };

/**
 * The next post for the extension, or null with how long to wait: one at a time, the oldest first, and never sooner
 * than `gapMinutes` after the last one went up (or started to).
 */
export async function nextFbShare(now = Date.now()): Promise<{ share: FbShareJob | null; waitMinutes: number }> {
  await tidyShares(now);
  const since = new Date(now - FB_SHARE_LIMITS.gapMinutes * 60000);
  const [recent] = await db
    .select({ postedAt: fbShares.postedAt, startedAt: fbShares.startedAt, status: fbShares.status })
    .from(fbShares)
    .where(or(eq(fbShares.status, "posting"), and(eq(fbShares.status, "posted"), gt(fbShares.postedAt, since))))
    .orderBy(desc(fbShares.postedAt))
    .limit(1);
  if (recent) {
    const at = (recent.postedAt ?? recent.startedAt ?? new Date(now)).getTime();
    return { share: null, waitMinutes: Math.max(1, Math.ceil((at + FB_SHARE_LIMITS.gapMinutes * 60000 - now) / 60000)) };
  }

  for (;;) {
    const [row] = await db
      .select({ id: fbShares.id, productId: fbShares.productId, text: fbShares.text, name: products.name, slug: products.slug, active: products.active })
      .from(fbShares)
      .innerJoin(products, eq(products.id, fbShares.productId))
      .where(eq(fbShares.status, "pending"))
      .orderBy(asc(fbShares.createdAt), asc(fbShares.id))
      .limit(1);
    if (!row) return { share: null, waitMinutes: 0 };
    // Hidden since it was queued: a link customers cannot open is not put up.
    if (!row.active) {
      await db.update(fbShares).set({ status: "failed", error: "hidden" }).where(eq(fbShares.id, row.id));
      continue;
    }
    return { share: { id: row.id, productId: row.productId, name: row.name, slug: row.slug, text: row.text }, waitMinutes: 0 };
  }
}

/**
 * What the extension says about one post. "posting" comes right before it presses „Публикуване“: from then on the
 * post is never handed out again, so a crash or a reload cannot put it up twice. "posted" may carry the post's address.
 */
export async function reportFbShare(id: number, outcome: string, postUrl?: string | null, detail?: string | null) {
  const [share] = await db.select().from(fbShares).where(eq(fbShares.id, id)).limit(1);
  if (!share || share.status === "cancelled" || share.status === "posted") return;
  if (outcome === "posting") {
    if (share.status === "pending") await db.update(fbShares).set({ status: "posting", startedAt: new Date(), error: null }).where(eq(fbShares.id, id));
    return;
  }
  if (outcome === "posted") {
    const url = postUrl && /^https:\/\/(www|web)\.facebook\.com\/groups\/[^/?#]+\/(posts|permalink)\/\d+\/?$/.test(postUrl) ? postUrl : null;
    await db.update(fbShares).set({ status: "posted", postedAt: new Date(), postUrl: url, error: null }).where(eq(fbShares.id, id));
    return;
  }
  // Pressed „Публикуване“ and then lost track: it may be up, so it is not tried again by itself.
  const code = share.status === "posting" && outcome !== "not-posted" ? "unsure" : outcome;
  await db
    .update(fbShares)
    .set({ status: "failed", error: detail ? `${code} (${detail})`.slice(0, 200) : code })
    .where(eq(fbShares.id, id));
}

/** The admin's „Опитай пак“: the same text goes back in line. */
export async function retryFbShare(id: number) {
  const [share] = await db.select().from(fbShares).where(eq(fbShares.id, id)).limit(1);
  if (!share || (share.status !== "failed" && share.status !== "cancelled")) return { error: "Този пост не чака повторение." };
  return queueFbShare(share.productId, share.text);
}

/** A product's posts in the group, newest first, for its page in the admin. */
export async function productFbShares(productId: number, now = Date.now()): Promise<FbShare[]> {
  await tidyShares(now);
  return db.select().from(fbShares).where(eq(fbShares.productId, productId)).orderBy(desc(fbShares.createdAt), desc(fbShares.id)).limit(8);
}

/** The latest posts of any product, with the product's name, for Админ → От Facebook. */
export async function recentFbShares(limit = 12, now = Date.now()) {
  await tidyShares(now);
  return db
    .select({ share: fbShares, product: { id: products.id, name: products.name, slug: products.slug } })
    .from(fbShares)
    .innerJoin(products, eq(products.id, fbShares.productId))
    .where(inArray(fbShares.status, ["pending", "posting", "posted", "failed"]))
    .orderBy(desc(fbShares.createdAt), desc(fbShares.id))
    .limit(limit);
}

/** How many posts wait for the extension right now (the admin page then nudges it, see FbShareMarker). */
export async function waitingFbShares() {
  const rows = await db.select({ id: fbShares.id }).from(fbShares).where(eq(fbShares.status, "pending"));
  return rows.length;
}
