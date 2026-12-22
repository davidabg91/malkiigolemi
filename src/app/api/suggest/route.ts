import type { NextRequest } from "next/server";
import { suggestForCart } from "@/lib/recommend";
import { idList, wholeNumber } from "@/lib/params";

/** Small things to add to the cart: /api/suggest?cart=12,40&missing=900 (cents to free delivery). */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  return Response.json(await suggestForCart(idList(q.get("cart")), wholeNumber(q.get("missing"))));
}
