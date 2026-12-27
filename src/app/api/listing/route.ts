import type { NextRequest } from "next/server";
import { z } from "zod";
import { MOST_AT_ONCE, PER_PAGE } from "@/lib/listing";
import { parseFilters, toListingFilters } from "@/lib/listing-params";
import { wholeNumber } from "@/lib/params";
import { listMore } from "@/lib/queries";

const ids = z.array(z.number().int().positive()).max(200);
/** Which list it is. Every one of them shows only products on sale, whatever is asked for. */
const listScope = z.strictObject({
  categoryIds: ids.optional(),
  brandId: z.number().int().positive().optional(),
  promo: z.boolean().optional(),
  isNew: z.boolean().optional(),
  atOnce: z.boolean().optional(),
  freeDelivery: z.boolean().optional(),
  upTo: z.number().int().nonnegative().optional(),
  ids: ids.optional(),
  q: z.string().max(60).optional(),
});

/** The next products of a list, as the customer scrolls down: /api/listing?scope={"promo":true}&sort=name&skip=24&take=24. */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  let asked: unknown;
  try {
    asked = JSON.parse(q.get("scope") ?? "");
  } catch {
    asked = null;
  }
  const scope = listScope.safeParse(asked);
  if (!scope.success) return Response.json({ error: "Непознат списък." }, { status: 400 });

  // Whole pages only, so that the same few answers are kept for everybody.
  const pages = Math.min(Math.max(1, Math.ceil(wholeNumber(q.get("take")) / PER_PAGE)), MOST_AT_ONCE / PER_PAGE);
  const from = Math.floor(wholeNumber(q.get("skip")) / PER_PAGE);
  const filters = { ...toListingFilters(parseFilters(Object.fromEntries(q))), page: undefined };
  return Response.json(await listMore(scope.data, filters, from * PER_PAGE, pages * PER_PAGE));
}
