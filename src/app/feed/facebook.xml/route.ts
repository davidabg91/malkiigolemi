import { productFeed } from "@/lib/product-feed";
import { absoluteUrl, feedAvailability, productImageUrl } from "@/lib/seo";
import { site } from "@/lib/site";

/**
 * Product feed for a Meta catalogue (Commerce Manager → Catalogue → Data sources → Data feed → scheduled,
 * https://<domain>/feed/facebook.xml). Google's format with two differences Meta needs: photos as JPEG through
 * /feed/img (Meta takes no WebP), and Meta's own words for availability. The product ids are the ones the pixel
 * sends (adContentId in lib/consent.ts), so ads can show people the products they looked at.
 */
export async function GET() {
  return productFeed({
    // The photo's file name rides along, so Meta fetches the picture again when the photo is changed.
    image: (p) => (p.image ? absoluteUrl(`/feed/img/${p.id}.jpg?v=${encodeURIComponent(p.image.split("/").pop() ?? "")}`) : productImageUrl(p)),
    availability: (p) => META_AVAILABILITY[feedAvailability(p)] ?? "in stock",
    brandless: site.name,
  });
}

const META_AVAILABILITY: Record<string, string> = {
  in_stock: "in stock",
  backorder: "available for order",
  preorder: "preorder",
  out_of_stock: "out of stock",
};
