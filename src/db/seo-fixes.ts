/**
 * Corrections from the SEO check of 22 December 2026: names for Google of products whose name in the shop does not
 * say what they are (or is the same as another one's), a misspelt brand, wrong units and a few typing mistakes.
 * Runs once. Each correction is made only while the field still holds what was found then, so nothing the admin has
 * changed since is touched; the old values are kept in `settings` under the same key.
 */
import { and, eq, inArray } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import { searchTextOf } from "../lib/slug";
import * as schema from "./schema";
import { brands, products, settings } from "./schema";

const KEY = "seo-fixes-2026-12";

/** By article number. What stands on the product's photo or in its own description, nothing more. */
const SEO_NAMES: Record<string, string> = {
  "12121224": "Коледно куфарче с игри, пъзел и стикери за деца",
  "12121229": "Магическо желе – креативен комплект за деца, 6 цвята",
  "12121238": "Влажни кърпички YUMOS Sensitive – 120 бр, зелена опаковка",
  "12121239": "Влажни кърпички YUMOS Sensitive – 120 бр, жълта опаковка",
  "12121240": "Влажни кърпички YUMOS Sensitive – 120 бр, розова опаковка",
  "12121243": "Дозатор за тесто за палачинки и мъфини",
  "12121268": "Купа за разбъркване с прозрачен капак",
  "12121270": "Стъклена чаша със стъклена сламка и бамбукова капачка, 550 мл",
  "12121287": "Комплект куфари 20 и 24 инча с чанта 14 инча",
  "12121303": "Lattafa Yara Moi – Дамски парфюм Eau de Parfum 100 мл",
  "12121323": "Текстилна чанта за съхранение с прозорец, 60 × 45 × 30 см",
  "12121350": "Стъклени чаши LAV за вино, шампанско, коктейл и уиски",
  "12121355": "Нощна лампа – проектор с луна и звезди за детска стая",
  "12121362": "Кутии за съхранение с цип и прозорец – 24 л и 100 л",
  "12121369": "Стъклен комплект – 2 чаши с дръжки и 2 купички",
  "12121382": "Тигани – за палачинки, уок с капак и грил тиган",
  "12121388": "Комплект за рисуване в триетажно куфарче Frozen – 52 части",
  "12121389": "Комплект за рисуване в триетажно куфарче Стич – 52 части",
  "12121390": "Комплект за рисуване в триетажно куфарче Мини Маус – 52 части",
  "12121391": "Комплект за рисуване в триетажно куфарче Спайдърмен – 52 части",
  "12121399": "Танцуващ робот играчка със светлини и музика",
  "12121400": "Джага – малка настолна футболна игра",
  "12121412": "Електрическа фурна за пица с термометър",
  "12121447": "Веселият Далматинец – музикална играчка с песни на български",
  "12121448": "Рисувателен комплект Frozen за деца над 3 години",
  "12121449": "Рисувателен комплект Disney Принцеси за деца над 3 години",
};

const UNITS: Record<string, [string, string]> = {
  "12121270": ["0.550мл", "550 мл"],
  "12121277": ["0,750 мл", "750 мл"],
};

/** Pieces of descriptions: what stood there, and what it should have been. */
const TEXTS: Record<string, [RegExp, string]> = {
  "12121270": [/0\.550 мл/, "550 мл"],
  // Both sizes cost the same now; the list still gave an older price for the small one.
  "12121318": [/\s*💶 Цена:\s*\* Малка – 2,50€\s*\* Голяма – 3€/u, ""],
  "12121442": [/класическия игра/, "класическата игра"],
  "12121452": [/алуминева/, "алуминиева"],
};

/** How many products were corrected; 0 when it had been done before. */
export async function applySeoFixes(db: LibSQLDatabase<typeof schema>) {
  const [done] = await db.select().from(settings).where(eq(settings.key, KEY)).limit(1);
  if (done) return 0;

  const [allBrands, rows] = await Promise.all([db.select().from(brands), db.select().from(products)]);
  const misspelt = allBrands.find((b) => b.slug === "lataffa");
  const lattafa = misspelt && !allBrands.some((b) => b.slug === "lattafa") ? { ...misspelt, slug: "lattafa", name: "Lattafa" } : null;
  const sano = allBrands.find((b) => b.slug === "sano");
  const sami = allBrands.find((b) => b.slug === "sami");

  const changes = rows.flatMap((p) => {
    const next = { ...p };
    if (!p.seoName && SEO_NAMES[p.sku]) next.seoName = SEO_NAMES[p.sku];
    if (UNITS[p.sku]?.[0] === p.unit) next.unit = UNITS[p.sku][1];
    if (TEXTS[p.sku]) next.description = p.description.replace(...TEXTS[p.sku]);
    // „Sano Maxima Baby“ stood under a brand "Sami", which is not on it.
    if (p.sku === "12121236" && sano && sami && p.brandId === sami.id) next.brandId = sano.id;
    const brand = next.brandId === lattafa?.id ? lattafa : allBrands.find((b) => b.id === next.brandId);
    if (next.unit !== p.unit || next.brandId !== p.brandId || (lattafa && p.brandId === lattafa.id)) {
      next.searchText = searchTextOf(next.name, brand?.name, next.sku, next.unit);
    }
    const fields = (["seoName", "unit", "description", "brandId", "searchText"] as const).filter((f) => next[f] !== p[f]);
    if (fields.length === 0) return [];
    const pick = (from: typeof p) => Object.fromEntries(fields.map((f) => [f, from[f]]));
    return [{ id: p.id, sku: p.sku, was: pick(p), now: pick(next) }];
  });

  const backup = { products: changes.map(({ sku, was }) => ({ sku, ...was })), brand: lattafa && misspelt };
  await db.batch([
    db.insert(settings).values({ key: KEY, value: JSON.stringify(backup) }),
    ...changes.map((c) => db.update(products).set(c.now).where(eq(products.id, c.id))),
    ...(lattafa && misspelt
      ? [db.update(brands).set({ slug: lattafa.slug, name: lattafa.name }).where(and(eq(brands.id, lattafa.id), inArray(brands.slug, ["lataffa"])))]
      : []),
  ]);
  return changes.length;
}
