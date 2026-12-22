import type { NextRequest } from "next/server";
import { idList, wholeNumber } from "@/lib/params";
import { explore } from "@/lib/recommend";

/** The next products of „Разгледай още от магазина“: /api/explore?skip=12&not=5,8. */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  return Response.json(await explore(idList(q.get("not")), wholeNumber(q.get("skip"))));
}
