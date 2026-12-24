import "server-only";
import { and, countDistinct, desc, eq, gt, gte, ne, sql } from "drizzle-orm";
import { cacheTag } from "next/cache";
import { db } from "@/db";
import { fbClaims, fbPosts, orders, products } from "@/db/schema";
import { isSoldOut } from "./on-hand";
import { catalogCacheLife } from "./pricing";
import { CATALOG_TAG, getLiveCards, type ProductCardData, sellable } from "./queries";

export type GroupProduct = ProductCardData & {
  /** In how many orders from the group it was. */
  orders: number;
};

/** The days looked at, and the fewest orders worth showing. */
const DAYS = 30;
const LEAST = 3;
const SHOWN = 6;

/**
 * What people ordered most with a comment in the Facebook group lately, for the window about the group. Only how
 * many orders: nobody's name or comment leaves the admin. Empty when there is too little to show.
 */
export async function getGroupFavourites(): Promise<GroupProduct[]> {
  "use cache";
  await catalogCacheLife();
  cacheTag(CATALOG_TAG);

  const n = countDistinct(orders.id);
  const rows = await db
    .select({ id: products.id, orders: n })
    .from(fbClaims)
    .innerJoin(fbPosts, eq(fbClaims.postId, fbPosts.id))
    .innerJoin(products, eq(fbPosts.productId, products.id))
    .innerJoin(orders, eq(fbClaims.orderId, orders.id))
    .where(and(sellable, eq(fbClaims.status, "ordered"), ne(orders.status, "cancelled"), gt(fbClaims.createdAt, sql`unixepoch() - ${DAYS * 86400}`)))
    .groupBy(products.id)
    .having(gte(n, LEAST))
    .orderBy(desc(n), desc(products.id))
    .limit(SHOWN * 2);
  const cards = await getLiveCards(rows.map((r) => r.id));
  const list = rows.flatMap((r) => cards.filter((c) => c.id === r.id && !isSoldOut(c)).map((c) => ({ ...c, orders: r.orders }))).slice(0, SHOWN);
  // One or two would look like nobody orders there.
  return list.length >= LEAST ? list : [];
}
