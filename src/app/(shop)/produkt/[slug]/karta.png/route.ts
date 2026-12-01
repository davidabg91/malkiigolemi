import ShareCard from "../opengraph-image";

/**
 * The product's share card at an address that stays the same. Next serves opengraph-image.tsx itself at an address
 * with a suffix it picks at build time ("opengraph-image-bnmmop"), which cannot be handed to Google in advance; the
 * plain "/opengraph-image" gives 404. This is the picture of a product without a photo of its own in the product's
 * structured data, the sitemap and the Merchant feed (`productImageUrl` in lib/seo.ts). Cached like the card itself.
 */
export async function GET(_request: Request, { params }: RouteContext<"/produkt/[slug]/karta.png">) {
  return ShareCard({ params });
}
