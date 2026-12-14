import { isFbExtensionRequest } from "@/lib/fb-ingest";
import { fbLiveSchema, saveFbEvents } from "@/lib/fb-live";

/** The extension tells what it is doing, step by step, as it does it. */
export async function POST(request: Request) {
  if (!isFbExtensionRequest(request)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const parsed = fbLiveSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, error: "bad request" }, { status: 400 });
  try {
    await saveFbEvents(parsed.data.events);
    return Response.json({ ok: true });
  } catch (e) {
    console.error("fb live report failed", e);
    return Response.json({ ok: false, error: "failed" }, { status: 500 });
  }
}
