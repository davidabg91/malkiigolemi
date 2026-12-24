import { and, eq } from "drizzle-orm";
import { after } from "next/server";
import { db } from "@/db";
import { products } from "@/db/schema";
import { visitorOf } from "@/lib/analytics";
import { LETTER_PAGES, TRIAL_TOKEN } from "@/lib/letter-mail";
import { recordLetterClick } from "@/lib/letters";
import { sellable } from "@/lib/queries";

/** Where the link leads: a product, or for one no longer on sale the page with the discounts. */
async function placeOf(to: string) {
  if (Object.hasOwn(LETTER_PAGES, to)) return LETTER_PAGES[to as keyof typeof LETTER_PAGES];
  const id = Number(to);
  if (!Number.isInteger(id) || id <= 0 || id > 1e9) return LETTER_PAGES.nachalo;
  const [product] = await db.select({ slug: products.slug }).from(products).where(and(eq(products.id, id), sellable)).limit(1);
  return product ? `/produkt/${product.slug}` : LETTER_PAGES.promo;
}

/**
 * Every link of the weekly letter (lib/letter-mail.ts): counts the opening and passes the reader on to the shop. No
 * cookie: the opening is written next to the letter itself. A program that only looks the links over is not counted, nor
 * is a reader whose browser asks not to be tracked.
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string; to: string }> }) {
  const { token, to } = await params;
  const place = await placeOf(to);
  const person = request.method === "GET" && request.headers.get("dnt") !== "1" && visitorOf(request.headers) !== null;
  if (person && token !== TRIAL_TOKEN) after(() => recordLetterClick(token).catch((e) => console.error("Letter click not recorded:", e)));
  return new Response(null, {
    status: 307,
    headers: { Location: `${place}?utm_source=pismo`, "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" },
  });
}
