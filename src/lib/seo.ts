import "server-only";
import { createHash } from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import { cacheTag } from "next/cache";
import { db } from "@/db";
import { brands, categories, products } from "@/db/schema";
import { availabilityOf, deliveryState } from "./availability";
import type { Counted } from "./on-hand";
import { freeDeliveriesOf, type FreeDeliverySource } from "./free-delivery";
import { catalogCacheLife, freeDeliveryColumns, pricedColumns } from "./pricing";
import { choiceWord, ownColorPrice, priceRange } from "./product-colors";
import { CATALOG_TAG, sellable } from "./queries";
import { deliveryDays, descriptionLine, extraUnit, plainText, shortTitle, tidyName, withoutPriceLines } from "./search-text";
import { originLabel } from "./countries";
import { COMPANY, shippingFor, site, STORE, WITHDRAWAL_DAYS } from "./site";

/**
 * What search engines and Google Shopping read about the shop: absolute addresses, the whole catalogue in
 * one list (sitemap, Merchant Center feed, llms.txt) and the structured data on product pages. Everything
 * comes from the database, so a product the admin adds is found without anyone touching this file.
 */

/** An absolute address on the shop's own domain. Pictures on Vercel Blob are already absolute. */
export function absoluteUrl(path: string) {
  if (/^https?:\/\//i.test(path)) return path;
  return `${site.url}${path.startsWith("/") ? "" : "/"}${path}`;
}

/** The product's photo as an absolute address, or its share card when it has no photo of its own. */
export function productImageUrl(p: { slug: string; image: string | null }) {
  return p.image ? absoluteUrl(p.image) : absoluteUrl(`/produkt/${p.slug}/karta.png`);
}

/**
 * The share card's address for og:image. Facebook keeps a picture by its address, so everything drawn on the card
 * (price above all) goes into the address: a new price is a new picture there and in our own cache.
 */
export function shareCardUrl(p: { slug: string; name: string; brand: string | null; unit: string; image: string | null; price: number; oldPrice: number | null }) {
  const drawn = JSON.stringify([p.name, p.brand, p.unit, p.image, p.price, p.oldPrice]);
  return absoluteUrl(`/produkt/${p.slug}/karta.png?v=${createHash("sha256").update(drawn).digest("hex").slice(0, 10)}`);
}

type Titled = { name: string; seoName?: string | null; brand: string | null; unit: string };

/**
 * "Име Марка 500 г": what people type into a search box, without the emoji and capitals of the name in the shop
 * (lib/search-text.ts). A name the admin wrote for Google is taken as it is.
 */
export function productTitle(p: Titled) {
  if (p.seoName?.trim()) return p.seoName.trim();
  const name = tidyName(p.name);
  const brand = p.brand && !name.toLowerCase().includes(p.brand.toLowerCase()) ? ` ${p.brand}` : "";
  const unit = extraUnit(name, p.unit);
  return `${name}${brand}${unit ? ` ${unit}` : ""}`;
}

/** The same, no longer than Google shows: the page's <title>. */
export const productPageTitle = (p: Titled) => shortTitle(productTitle(p));

/** The product's description for schema.org and the feeds: without emoji and without prices typed in it. */
export const cleanDescription = (description: string) =>
  plainText(withoutPriceLines(description)).replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();

/** The colours, only when they are colours: the same list also holds sizes, flavours and models. */
export const realColors = (colors: readonly string[]) => (colors.length > 0 && choiceWord(colors) === "цвят" ? [...colors] : []);

/**
 * The lowest price the product is sold at, and the crossed-out one that belongs to it. It is what the product's
 * page shows before anything is chosen, so the page, its structured data and the feeds all state the same price.
 */
export function lowestPrice(p: { price: number; oldPrice: number | null; colors: string[]; colorPrices: (number | null)[]; colorOnHand?: (number | null)[]; promoPercent: number | null }) {
  const { min, max } = priceRange(p);
  if (min === p.price) return { price: min, oldPrice: p.oldPrice, from: max > min };
  const own = p.colors.map((c) => ownColorPrice(p, c)).find((o) => o?.price === min);
  return { price: min, oldPrice: own?.oldPrice ?? null, from: max > min };
}

/** The text a page shows in search results: the product's own description, or one built from its facts. */
export function productDescription(
  p: Titled & { description: string; origin: string | null } & Parameters<typeof lowestPrice>[0],
  categoryName?: string | null,
) {
  const text = descriptionLine(p.description, p.name);
  // A name written for Google says what the text often does not, and tells apart products described in the same words.
  const own = p.seoName && text && !text.includes(p.seoName) ? `${p.seoName}. ${text}` : text;
  if (own.length >= 70) return clip(own, 160);
  const { price, from } = lowestPrice(p);
  const facts = [
    own.includes(productTitle(p)) ? null : productTitle(p),
    categoryName ? `от категория ${categoryName}` : null,
    p.origin ? `произход ${originLabel(p.origin)}` : null,
  ].filter(Boolean);
  const lead = own ? `${own}${/[.!?…]$/.test(own) ? "" : "."} ` : "";
  const rest = facts.join(", ");
  return clip(`${lead}${rest.charAt(0).toUpperCase()}${rest.slice(1)} — ${from ? "от " : ""}${euro(price)}. Поръчай онлайн с доставка до офис, адрес или автомат в цяла България.`, 160);
}

function clip(text: string, max: number) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 20))}…`;
}

const euro = (cents: number) => `${(cents / 100).toFixed(2).replace(".", ",")} €`;

/** schema.org availability for the status shown on the product. */
export function schemaAvailability(p: { availability?: string | null; deliveryTime?: string | null } & Counted) {
  switch (deliveryState(p).kind) {
    case "soldout":
      return "https://schema.org/OutOfStock";
    case "expected":
      return "https://schema.org/PreOrder";
    case "delivery":
      return "https://schema.org/BackOrder";
    default:
      return "https://schema.org/InStock";
  }
}

/** The same status in the words of a Google Merchant Center feed. */
export function feedAvailability(p: { availability?: string | null; deliveryTime?: string | null } & Counted) {
  switch (deliveryState(p).kind) {
    case "soldout":
      return "out_of_stock";
    case "expected":
      return "preorder";
    case "delivery":
      return "backorder";
    default:
      return "in_stock";
  }
}

/** The shop as an organisation, referenced from every product offer. */
export const organizationId = `${site.url}/#organization`;

export function organizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "OnlineStore",
    "@id": organizationId,
    name: site.name,
    legalName: COMPANY.name,
    url: site.url,
    logo: absoluteUrl("/favicon.png"),
    image: absoluteUrl("/opengraph-image"),
    description: site.description,
    email: site.email,
    telephone: site.phoneHref.replace("tel:", ""),
    vatID: COMPANY.vatNumber ?? undefined,
    taxID: COMPANY.eik,
    address: {
      "@type": "PostalAddress",
      streetAddress: "ж.к. Сторгозия, бл. 13, ет. 5, ап. 26",
      addressLocality: "Плевен",
      postalCode: "5800",
      addressCountry: "BG",
    },
    areaServed: { "@type": "Country", name: "България" },
    sameAs: [site.facebookUrl],
    hasMerchantReturnPolicy: returnPolicy(),
  };
}

/** The shop in Pleven, where people walk in: apart from the company, whose registered address is another one. */
export function storeJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Store",
    "@id": `${site.url}/#store`,
    name: site.name,
    url: absoluteUrl("/kontakti"),
    image: absoluteUrl("/opengraph-image"),
    telephone: site.phoneHref.replace("tel:", ""),
    email: site.email,
    address: { "@type": "PostalAddress", streetAddress: STORE.street, addressLocality: STORE.city, addressCountry: "BG" },
    hasMap: STORE.mapsUrl,
    openingHoursSpecification: {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Tuesday", "Wednesday", "Thursday", "Friday"],
      opens: "11:30",
      closes: "18:30",
    },
    parentOrganization: { "@id": organizationId },
  };
}

export function websiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${site.url}/#website`,
    name: site.name,
    url: site.url,
    inLanguage: "bg",
    publisher: { "@id": organizationId },
    // Lets Google show a search box for the shop under its result.
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${site.url}/tarsene?q={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  };
}

/** 14 days to send it back, by post, at the customer's cost (ЗЗП чл. 50). */
export function returnPolicy() {
  return {
    "@type": "MerchantReturnPolicy",
    applicableCountry: "BG",
    returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
    merchantReturnDays: WITHDRAWAL_DAYS,
    returnMethod: "https://schema.org/ReturnByMail",
    returnFees: "https://schema.org/ReturnFeesCustomerResponsibility",
    merchantReturnLink: absoluteUrl("/otkaz"),
  };
}

/**
 * The cheapest delivery a customer can choose for the product, in cents: nothing for one that ships free
 * with a courier (lib/free-delivery.ts; any customer gets it by paying by card), otherwise a courier office. The product's page and the Merchant
 * Center feed both state it, so they cannot disagree with the "Безплатна доставка" banner.
 */
export const cheapestShipping = (p: FreeDeliverySource) => (freeDeliveriesOf(p).length > 0 ? 0 : shippingFor("office", 0));

/** Days on the road once the parcel is sent. */
const TRANSIT = { min: 1, max: 3 };

/**
 * Days until the parcel is sent: at once, or what is left of the time written on the product ("7 дни" is until it
 * reaches the customer). Null when goods are on their way to the shop and nobody has said for when.
 */
function handlingDays(p: { availability?: string | null; deliveryTime?: string | null }) {
  if (availabilityOf(p) === "available") return { min: 0, max: 1 };
  const days = deliveryDays(p.deliveryTime);
  if (!days) return null;
  const max = Math.max(1, days.max - TRANSIT.max);
  return { min: Math.min(max, Math.max(0, days.min - TRANSIT.min)), max };
}

/** Cheapest delivery for the product and how long it takes. */
export function shippingDetails(p: FreeDeliverySource & { availability?: string | null; deliveryTime?: string | null }) {
  const handling = handlingDays(p);
  return {
    "@type": "OfferShippingDetails",
    shippingDestination: { "@type": "DefinedRegion", addressCountry: "BG" },
    shippingRate: { "@type": "MonetaryAmount", value: (cheapestShipping(p) / 100).toFixed(2), currency: "EUR" },
    deliveryTime: {
      "@type": "ShippingDeliveryTime",
      handlingTime: handling ? { "@type": "QuantitativeValue", minValue: handling.min, maxValue: handling.max, unitCode: "DAY" } : undefined,
      transitTime: { "@type": "QuantitativeValue", minValue: TRANSIT.min, maxValue: TRANSIT.max, unitCode: "DAY" },
    },
  };
}

export function breadcrumbJsonLd(items: { name: string; path?: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [{ name: "Начало", path: "/" }, ...items].map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: item.path ? absoluteUrl(item.path) : undefined,
    })),
  };
}

/** JSON-LD safe to drop into a <script> tag. */
export function jsonLdHtml(data: unknown) {
  return { __html: JSON.stringify(data).replace(/</g, "\\u003c") };
}

/** Every product on sale, with what the sitemap, the Merchant Center feed and llms.txt need. */
export async function getSeoCatalog() {
  "use cache";
  await catalogCacheLife();
  cacheTag(CATALOG_TAG);

  const parent = sql<string | null>`(select p.name from categories p where p.id = ${categories.parentId})`;
  const parentSlug = sql<string | null>`(select p.slug from categories p where p.id = ${categories.parentId})`;
  return db
    .select({
      id: products.id,
      slug: products.slug,
      sku: products.sku,
      name: products.name,
      seoName: products.seoName,
      gtin: products.gtin,
      description: products.description,
      unit: products.unit,
      image: products.image,
      images: products.images,
      origin: products.origin,
      availability: products.availability,
      deliveryTime: products.deliveryTime,
      ...freeDeliveryColumns,
      colors: products.colorOptions,
      colorPrices: products.colorPrices,
      onHand: products.onHand,
      colorOnHand: products.colorOnHand,
      createdAt: products.createdAt,
      ...pricedColumns,
      brand: brands.name,
      category: categories.name,
      categorySlug: categories.slug,
      parentCategory: parent,
      parentSlug,
    })
    .from(products)
    .innerJoin(categories, eq(products.categoryId, categories.id))
    .leftJoin(brands, eq(products.brandId, brands.id))
    .where(sellable)
    .orderBy(asc(products.id));
}

export type SeoProduct = Awaited<ReturnType<typeof getSeoCatalog>>[number];

/** Categories and brands that have something on sale, for the sitemap. */
export async function getSeoListings() {
  "use cache";
  await catalogCacheLife();
  cacheTag(CATALOG_TAG);

  const cats = await db
    .select({ id: categories.id, slug: categories.slug, parentId: categories.parentId })
    .from(categories)
    .where(eq(categories.active, true));
  // Only categories with something in them: Google counts an empty page against the shop.
  const filled = new Set((await db.selectDistinct({ id: products.categoryId }).from(products).where(sellable)).map((p) => p.id));
  const roots = new Map(cats.filter((c) => c.parentId === null).map((c) => [c.id, c.slug]));
  const categoryPaths = cats.flatMap((c) => {
    if (!filled.has(c.id) && !cats.some((sub) => sub.parentId === c.id && filled.has(sub.id))) return [];
    if (c.parentId === null) return [`/kategoria/${c.slug}`];
    const root = roots.get(c.parentId);
    return root ? [`/kategoria/${root}/${c.slug}`] : [];
  });

  const brandRows = await db
    .selectDistinct({ slug: brands.slug })
    .from(brands)
    .innerJoin(products, and(eq(products.brandId, brands.id), sellable));
  return { categoryPaths, brandPaths: brandRows.map((b) => `/marka/${b.slug}`) };
}
