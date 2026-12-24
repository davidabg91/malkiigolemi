import "server-only";
import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { categories, letters, products } from "@/db/schema";
import { availabilityOf, deliveryState, type Availability } from "./availability";
import { discountPercent } from "./format";
import type { LetterPicks } from "./letter-plan";
import { isSoldOut } from "./on-hand";
import { pricedColumns, promoEndsAt } from "./pricing";
import { priceRange } from "./product-colors";
import { sellable } from "./queries";

/**
 * Which products go in the weekly letter (lib/letters.ts): five discounts and five new ones. Everything is read as the
 * shop sells it at this moment; a product that ran out or was hidden never gets in, whoever chose it.
 */
export const LETTER_SIZE = 5;

/** A "discount" smaller than this is not worth a line in the letter („8,99 € вместо 9,00 €“). */
const LEAST_PERCENT = 5;
const LEAST_SAVING = 20;
/** Products from this many letters back give way to others, so that the letter is not the same every week. */
const REST_LETTERS = 4;
/** A promotion that ends sooner than this is over before many have opened the letter. */
const LEAST_TIME = 86_400_000;
/** Of one category at most this many in each half, while there is something else. */
const PER_CATEGORY = 2;

export type LetterProduct = {
  id: number;
  name: string;
  /** Size or weight, when it says something: "1 бр" is every product. */
  unit: string;
  image: string | null;
  price: number;
  /** Its colours or sizes cost differently and this is the lowest price. */
  from: boolean;
  /** The real former price; null when the product is not reduced, or by next to nothing. */
  oldPrice: number | null;
  percent: number;
  /** A delivery longer than usual, as the shop's cards say it ("Доставка 7 дни"); null when it is sent at once. */
  note: string | null;
  availability: Availability;
  isNew: boolean;
  categoryId: number;
  /** When its promotion ends (Админ → Промоции); null for one reduced by a former price typed on the product. */
  until: Date | null;
  views: number;
  createdAt: Date;
};

export type LetterChoice = {
  promo: LetterProduct[];
  fresh: LetterProduct[];
  /** The most opened products, in place of the discounts that are missing. Shown as what they are, with their usual price. */
  popular: LetterProduct[];
  /** Chosen by the admin, but cannot be in the letter now: sold out, hidden, or no longer reduced. */
  dropped: { id: number; name: string; why: "gone" | "not-reduced" }[];
};

/** Everything on sale that has not run out. */
export async function letterPool(): Promise<LetterProduct[]> {
  const rows = await db
    .select({
      id: products.id,
      name: products.name,
      unit: products.unit,
      image: products.image,
      ...pricedColumns,
      promoEnds: promoEndsAt,
      colorOptions: products.colorOptions,
      colorPrices: products.colorPrices,
      onHand: products.onHand,
      colorOnHand: products.colorOnHand,
      availability: products.availability,
      deliveryTime: products.deliveryTime,
      isNew: products.isNew,
      categoryId: products.categoryId,
      views: products.views,
      createdAt: products.createdAt,
    })
    .from(products)
    // Not only for order: with a second table the columns keep their table's name, which the prices' subqueries need.
    .innerJoin(categories, eq(products.categoryId, categories.id))
    .where(sellable);
  return rows
    .filter((p) => !isSoldOut(p))
    .map((p) => {
      const range = priceRange(p);
      // As on the shop's cards: a former price stands only next to the one price it belongs to.
      const reduced = range.min === p.price && range.min === range.max && p.oldPrice && p.oldPrice - p.price >= LEAST_SAVING && discountPercent(p.price, p.oldPrice) >= LEAST_PERCENT;
      const oldPrice = reduced ? p.oldPrice : null;
      return {
        id: p.id,
        // Names pasted from a chat come with its bold marks ("**Име**").
        name: p.name.replaceAll("**", "").trim(),
        unit: /^1\s*бр\.?$/i.test(p.unit.trim()) ? "" : p.unit.trim(),
        image: p.image,
        price: range.min,
        from: range.min < range.max,
        oldPrice,
        percent: discountPercent(range.min, oldPrice),
        note: availabilityOf(p) === "available" ? null : deliveryState(p).label,
        availability: availabilityOf(p),
        isNew: p.isNew,
        categoryId: p.categoryId,
        until: p.promoPercent !== null && p.promoEnds ? new Date(p.promoEnds * 1000) : null,
        views: p.views,
        createdAt: p.createdAt,
      };
    });
}

export const isReduced = (p: LetterProduct) => p.oldPrice !== null;

/** How many of the last letters each product was in, by its id. */
async function recentlySent(): Promise<Map<number, number>> {
  const last = await db.select({ promo: letters.promoIds, fresh: letters.freshIds }).from(letters).orderBy(desc(letters.day)).limit(REST_LETTERS);
  const times = new Map<number, number>();
  for (const l of last) for (const id of [...l.promo, ...l.fresh]) times.set(id, (times.get(id) ?? 0) + 1);
  return times;
}

/** Takes the first `room` of a sorted list, without crowding one category while there are others. */
function spread(sorted: LetterProduct[], room: number, already: LetterProduct[]): LetterProduct[] {
  const taken: LetterProduct[] = [];
  const count = (c: number) => [...already, ...taken].filter((p) => p.categoryId === c).length;
  for (const p of sorted) if (taken.length < room && count(p.categoryId) < PER_CATEGORY) taken.push(p);
  for (const p of sorted) if (taken.length < room && !taken.includes(p)) taken.push(p);
  // In their own order, the best first, whichever round they came in.
  return sorted.filter((p) => taken.includes(p));
}

/** Compares by the first rule that tells two products apart; smaller comes first. */
const by = (...rules: ((p: LetterProduct) => number)[]) => (a: LetterProduct, b: LetterProduct) => {
  for (const rule of rules) {
    const d = rule(a) - rule(b);
    if (d) return d;
  }
  return b.id - a.id;
};

/** The products for the letter: what the admin chose, as far as it can still be bought, and the rest by itself. */
export function chooseProducts(pool: LetterProduct[], picks: LetterPicks, times: ReadonlyMap<number, number> = new Map(), now = new Date()): LetterChoice {
  const byId = new Map(pool.map((p) => [p.id, p]));
  const dropped: LetterChoice["dropped"] = [];
  const picked = (ids: number[] | null, fits: (p: LetterProduct) => boolean) =>
    [...new Set(ids ?? [])].flatMap((id) => {
      const p = byId.get(id);
      if (p && fits(p)) return [p];
      dropped.push({ id, name: p?.name ?? "", why: p ? "not-reduced" : "gone" });
      return [];
    });
  const promo = picked(picks.promo, isReduced).slice(0, LETTER_SIZE);
  const fresh = picked(picks.fresh, () => true)
    .filter((p) => !promo.includes(p))
    .slice(0, LETTER_SIZE);

  const used = new Set([...promo, ...fresh].map((p) => p.id));
  const not = new Set(picks.not);
  const free = () => pool.filter((p) => !used.has(p.id) && !not.has(p.id));
  const add = (to: LetterProduct[], more: LetterProduct[]) => {
    to.push(...more);
    for (const p of more) used.add(p.id);
  };
  const seen = (p: LetterProduct) => times.get(p.id) ?? 0;
  const noPhoto = (p: LetterProduct) => (p.image ? 0 : 1);
  const lasts = (p: LetterProduct) => !p.until || p.until.getTime() - now.getTime() > LEAST_TIME;
  // What has not come to the shop yet can be ordered too, but a letter should first offer what can be sent.
  const awaited = (p: LetterProduct) => (p.availability === "expected" ? 1 : 0);

  add(promo, spread(free().filter((p) => isReduced(p) && lasts(p)).sort(by(noPhoto, seen, awaited, (p) => (p.until ? 0 : 1), (p) => -p.percent, (p) => -p.views)), LETTER_SIZE - promo.length, promo));
  add(fresh, spread(free().filter((p) => p.isNew).sort(by(noPhoto, seen, awaited, (p) => -p.createdAt.getTime())), LETTER_SIZE - fresh.length, fresh));
  const popular = spread(free().sort(by(noPhoto, awaited, seen, (p) => -p.views)), LETTER_SIZE - promo.length, []);
  return { promo, fresh, popular, dropped };
}

/** The same, read from the shop now. */
export async function chooseNow(picks: LetterPicks): Promise<LetterChoice> {
  const [pool, times] = await Promise.all([letterPool(), recentlySent()]);
  const choice = chooseProducts(pool, picks, times);
  const nameless = choice.dropped.filter((d) => !d.name).map((d) => d.id);
  const names = nameless.length ? await db.select({ id: products.id, name: products.name }).from(products).where(inArray(products.id, nameless)) : [];
  for (const d of choice.dropped) d.name ||= names.find((n) => n.id === d.id)?.name ?? "изтрит продукт";
  return choice;
}
