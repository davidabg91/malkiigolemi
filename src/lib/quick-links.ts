import "server-only";
import { cacheTag } from "next/cache";
import { catalogCacheLife } from "./pricing";
import { CATALOG_TAG, countProducts, type ListingScope } from "./queries";

/** „До 5 €“: the limit in cents, the price as it is right now. */
export const UP_TO = 500;

/** The lists behind the quick links under the search (components/layout/QuickLinks.tsx) that may run empty. */
export const QUICK_LISTS = {
  "/promo": { promo: true },
  "/novi": { isNew: true },
  "/nalichni": { atOnce: true },
  "/bezplatna-dostavka": { freeDelivery: true },
  "/do-5-evro": { upTo: UP_TO },
} satisfies Record<string, ListingScope>;

/** The addresses of the lists with nothing in them right now: their links are left out. */
export async function getEmptyQuickLinks(): Promise<string[]> {
  "use cache";
  await catalogCacheLife();
  cacheTag(CATALOG_TAG);

  const counts = await Promise.all(Object.entries(QUICK_LISTS).map(async ([path, scope]) => ({ path, n: await countProducts(scope) })));
  return counts.filter((c) => c.n === 0).map((c) => c.path);
}
