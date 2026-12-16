import { getSession } from "@/lib/auth";
import { capiCheck } from "@/lib/meta-capi";

/**
 * Checks the Meta Conversions API for a signed-in admin: /api/admin/meta-test shows the setup;
 * ?order=LM-XXXXXXXX&code=TEST12345 sends that order's purchase again with the test code from
 * Events Manager → Test events and shows Meta's answer.
 */
export async function GET(request: Request) {
  if ((await getSession())?.role !== "admin") return new Response(null, { status: 404 });
  const url = new URL(request.url);
  const order = url.searchParams.get("order")?.trim().toUpperCase() || null;
  const code = url.searchParams.get("code")?.trim() || null;
  return Response.json(await capiCheck(order, code), { headers: { "Cache-Control": "private, no-store" } });
}
