import type { NextRequest } from "next/server";
import { idList } from "@/lib/params";
import { getLiveCards } from "@/lib/queries";

/** Products a browser remembers, as they are right now: /api/cards?ids=12,40. The ones no longer on sale are missing. */
export async function GET(request: NextRequest) {
  return Response.json(await getLiveCards(idList(request.nextUrl.searchParams.get("ids"))));
}
