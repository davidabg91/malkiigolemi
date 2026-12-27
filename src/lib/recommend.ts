import "server-only";
import { and, asc, desc, eq, gte, sql } from "drizzle-orm";
import { cacheTag } from "next/cache";
import { db } from "@/db";
import { EXPLORE_PAGE } from "@/components/product/product-grid";
import { categories, events, products } from "@/db/schema";
import { catalogCacheLife } from "./pricing";
import { CATALOG_TAG, getLiveCards, sellable, type ProductCardData } from "./queries";

/**
 * What else to show a customer: under a product, in the cart, and at the end of a product's page.
 * Everything is picked from the shop's own facts: the category, the categories near it, and how often
 * a product is opened. Nothing is kept about the customer.
 */

type Entry = { id: number; slug: string; price: number; views: number; choice: boolean; out: boolean; categoryId: number; rootId: number };

/** Every product on sale, the most opened first, with just what choosing needs. */
async function getPool(): Promise<{ entries: Entry[]; near: Record<number, number[]> }> {
  "use cache";
  await catalogCacheLife();
  cacheTag(CATALOG_TAG);

  const [rows, tree] = await Promise.all([
    db
      .select({ id: products.id, slug: products.slug, price: products.price, views: products.views, colors: products.colorOptions, onHand: products.onHand, categoryId: products.categoryId, rootId: sql<number>`coalesce(${categories.parentId}, ${categories.id})` })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(sellable)
      .orderBy(desc(products.views), desc(products.id)),
    db.select({ id: categories.id, name: categories.name, parentId: categories.parentId }).from(categories).orderBy(asc(categories.id)),
  ]);
  return {
    entries: rows.map(({ colors, onHand, ...r }) => ({ ...r, choice: colors.length > 0, out: colors.length === 0 && onHand === 0 })),
    near: Object.fromEntries(tree.map((c) => [c.id, nearCategories(c, tree)])),
  };
}

type Cat = { id: number; name: string; parentId: number | null };

// The beginning of each longer word: „Играчки“, „Дървени играчки“ and „Играчки за най-малките“ share "играч".
const stems = (name: string) => name.toLocaleLowerCase("bg").match(/\p{L}{5,}/gu)?.map((w) => w.slice(0, 5)) ?? [];

/** The categories close to one: under the same main category, or named after the same thing (many main categories are). */
function nearCategories(category: Cat, all: Cat[]) {
  const rootOf = (c: Cat) => all.find((r) => r.id === c.parentId) ?? c;
  const root = rootOf(category);
  const words = new Set(stems(root.name));
  return all.filter((c) => c.id !== category.id && (rootOf(c).id === root.id || stems(rootOf(c).name).some((w) => words.has(w)))).map((c) => c.id);
}

/** The products for these ids, in this order, priced as they are right now. */
async function inOrder(ids: number[]): Promise<ProductCardData[]> {
  const found = new Map((await getLiveCards(ids)).map((p) => [p.id, p]));
  return ids.flatMap((id) => found.get(id) ?? []);
}

/**
 * Fills the row under a product when its own category is too small (`room` places are left in it): from the
 * categories near it, then the most opened in the shop.
 */
export async function relatedFromElsewhere(categoryId: number, room: number): Promise<ProductCardData[]> {
  "use cache";
  await catalogCacheLife();
  cacheTag(CATALOG_TAG);

  if (room <= 0) return [];
  const { entries, near } = await getPool();
  const close = new Set(near[categoryId] ?? []);
  const others = entries.filter((e) => e.categoryId !== categoryId);
  const more = [...others.filter((e) => close.has(e.categoryId)), ...others.filter((e) => !close.has(e.categoryId))].slice(0, room);
  return inOrder(more.map((e) => e.id));
}

/** How far back „Най-търсени“ looks. */
const WANTED_DAYS = 14;

/**
 * „Най-търсени“: the products opened by the most different visitors in the last two weeks. When too few were
 * opened, the most opened of all time follow.
 */
export async function getMostWantedIds(count: number): Promise<number[]> {
  "use cache";
  await catalogCacheLife();
  cacheTag(CATALOG_TAG);

  const since = new Date(Date.now() - WANTED_DAYS * 86_400_000).toISOString().slice(0, 10);
  const [{ entries }, opened] = await Promise.all([
    getPool(),
    // Matched to the products here, not in the query: a join on the address has no index to use, so it read all
    // these views again for every product (the database counts, and charges for, every row read).
    db
      .select({ path: events.path, visitors: sql<number>`count(distinct ${events.visitor})` })
      .from(events)
      .where(and(eq(events.type, "view"), eq(events.kind, "product"), gte(events.day, since)))
      .groupBy(events.path),
  ]);
  const visitorsOf = new Map(opened.map((o) => [o.path, Number(o.visitors)]));
  const visitors = (e: Entry) => visitorsOf.get(`/produkt/${e.slug}`) ?? 0;
  // The entries come the most opened of all time first, and equal ones keep that order.
  return entries
    .toSorted((a, b) => visitors(b) - visitors(a))
    .slice(0, count)
    .map((e) => e.id);
}

export async function getMostWanted(count = 12): Promise<ProductCardData[]> {
  "use cache";
  await catalogCacheLife();
  cacheTag(CATALOG_TAG);

  return inOrder(await getMostWantedIds(count));
}

/** Sums in cents: what counts as a small addition once delivery is free already, and the least the limit goes down to. */
const SMALL = 1000;
const LEAST = 500;

/**
 * Small things to add to a cart. `missing` is what the sum lacks for free delivery (0 = nothing): then nothing
 * much dearer than that is offered. Products with a choice of colour are left out, as one tap cannot add them, and so
 * are the ones that ran out.
 */
export async function suggestForCart(cart: number[], missing: number, count = 8): Promise<ProductCardData[]> {
  const { entries, near } = await getPool();
  const inCart = new Set(cart);
  const own = new Set(entries.filter((e) => inCart.has(e.id)).map((e) => e.categoryId));
  const close = new Set([...own].flatMap((c) => near[c] ?? []));
  const limit = missing > 0 ? Math.max(LEAST, Math.round(missing * 1.3)) : SMALL;
  const fits = entries.filter((e) => !inCart.has(e.id) && !e.choice && !e.out && e.price <= limit);
  const tier = (e: Entry) => (own.has(e.categoryId) ? 0 : close.has(e.categoryId) ? 1 : 2);
  const picked: number[] = [];
  const perCategory = new Map<number, number>();
  // A few from what is being bought and near it, the rest from all over the shop: no more than two of a kind.
  for (const t of [0, 1, 2]) {
    const until = t === 0 ? 2 : t === 1 ? Math.ceil(count / 2) : count;
    for (const e of fits.filter((x) => tier(x) === t)) {
      if (picked.length >= until) break;
      const n = perCategory.get(e.categoryId) ?? 0;
      if (n >= 2) continue;
      perCategory.set(e.categoryId, n + 1);
      picked.push(e.id);
    }
  }
  return inOrder(picked);
}

/**
 * A walk through the whole shop: the most opened product of every main category, then the second of each, and
 * so on, without the ones in `not` (what the customer has just seen).
 */
export async function explore(not: number[], skip: number): Promise<{ items: ProductCardData[]; more: boolean }> {
  const { entries } = await getPool();
  const seen = new Set(not);
  const round = new Map<number, number>();
  const order = entries
    .filter((e) => !seen.has(e.id))
    .map((e, i) => {
      const n = round.get(e.rootId) ?? 0;
      round.set(e.rootId, n + 1);
      return { id: e.id, n, i };
    })
    .sort((a, b) => a.n - b.n || a.i - b.i);
  return { items: await inOrder(order.slice(skip, skip + EXPLORE_PAGE).map((e) => e.id)), more: order.length > skip + EXPLORE_PAGE };
}
