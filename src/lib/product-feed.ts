import { connection } from "next/server";
import { deliveryDays } from "@/lib/search-text";
import { absoluteUrl, cheapestShipping, cleanDescription, feedAvailability, getSeoCatalog, lowestPrice, productDescription, productImageUrl, productTitle, realColors } from "@/lib/seo";
import { site } from "@/lib/site";

type FeedProduct = Awaited<ReturnType<typeof getSeoCatalog>>[number];

/**
 * The product feed in Google's RSS format, which Meta's catalogues read as well. `image` and `availability`
 * differ: Meta takes no WebP photos and calls a product sent on order "available for order". Meta also refuses a
 * product without a brand, so there the shop's own name stands in (`brandless`); Google wants it left out.
 */
export async function productFeed(opts: { image?: (p: FeedProduct) => string; availability?: (p: FeedProduct) => string; brandless?: string } = {}) {
  // The dates below are counted from today, so the feed is made when it is asked for, not when the site is built.
  await connection();
  const today = Date.now();
  const catalog = await getSeoCatalog();
  const items = catalog.map((p) => {
    const { price, oldPrice } = lowestPrice(p);
    const onSale = oldPrice !== null && oldPrice > price;
    const availability = feedAvailability(p);
    // Google asks for a day on everything that is not sent at once; a text that names no days gives none. What ran out
    // stays in the feed as such, with no day: nobody knows when it comes.
    const days = availability === "in_stock" || availability === "out_of_stock" ? null : deliveryDays(p.deliveryTime);
    const type = [p.parentCategory, p.category].filter(Boolean).join(" > ");
    const fields: [string, string | null | undefined][] = [
      ["g:id", p.sku || String(p.id)],
      ["g:title", productTitle(p).slice(0, 150)],
      ["g:description", (cleanDescription(p.description) || productDescription(p, p.category)).slice(0, 5000)],
      ["g:link", absoluteUrl(`/produkt/${p.slug}`)],
      ["g:image_link", opts.image ? opts.image(p) : productImageUrl(p)],
      ["g:availability", opts.availability ? opts.availability(p) : availability],
      ["g:availability_date", days ? new Date(today + days.max * 86_400_000).toISOString().slice(0, 16) + "Z" : null],
      ["g:price", money(onSale ? oldPrice : price)],
      ["g:sale_price", onSale ? money(price) : null],
      ["g:brand", p.brand ?? opts.brandless],
      ["g:condition", "new"],
      ["g:gtin", p.gtin],
      // "No identifiers" is only true for goods without a brand; a branded one simply has no barcode typed yet.
      ["g:identifier_exists", p.brand || p.gtin ? null : "no"],
      ["g:product_type", type],
      ["g:color", realColors(p.colors).slice(0, 3).join("/")],
    ];
    // The product's other photos. Not for Meta, which takes no WebP: `opts.image` is its converted main photo.
    if (!opts.image) for (const src of p.images) fields.push(["g:additional_image_link", absoluteUrl(src)]);
    return `<item>${fields
      .filter(([, v]) => v)
      .map(([k, v]) => `<${k}>${xml(v!)}</${k}>`)
      .join("")}<g:shipping><g:country>BG</g:country><g:price>${money(cheapestShipping(p))}</g:price></g:shipping></item>`;
  });

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
<channel>
<title>${xml(site.name)}</title>
<link>${site.url}</link>
<description>${xml(site.description)}</description>
${items.join("\n")}
</channel>
</rss>`;
  return new Response(body, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=0, s-maxage=3600" } });
}

const money = (cents: number) => `${(cents / 100).toFixed(2)} EUR`;

function xml(s: string) {
  return s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
