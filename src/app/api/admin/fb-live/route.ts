import { getSession } from "@/lib/auth";
import { fbLiveState } from "@/lib/fb-live";

/** What the bot is doing right now, for the window in Админ → От Facebook. For a signed-in admin only. */
export async function GET() {
  if ((await getSession())?.role !== "admin") return new Response(null, { status: 404 });
  return Response.json(await fbLiveState(), { headers: { "Cache-Control": "private, no-store" } });
}
