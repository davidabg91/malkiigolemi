import { productFeed } from "@/lib/product-feed";

/**
 * Product feed for Google Merchant Center (free listings in Google Shopping and the Shopping tab).
 * Add https://<domain>/feed/google.xml in Merchant Center → Products → Feeds as a scheduled fetch;
 * every product on sale is in it, new ones included, with its current price and availability.
 */
export async function GET() {
  return productFeed();
}
