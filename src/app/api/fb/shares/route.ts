import { z } from "zod";
import { isFbExtensionRequest } from "@/lib/fb-ingest";
import { isFbBotPaused } from "@/lib/fb-bot";
import { nextFbShare, reportFbShare } from "@/lib/fb-share";
import { site } from "@/lib/site";

const noStore = { "Cache-Control": "private, no-store" };

/**
 * The next product the browser extension should put up as a post in the group (or none, with how many minutes to
 * wait before the next one may go up). The extension opens the group, writes `text`, adds the photo from
 * /api/fb/shares/<id>/photo and publishes.
 */
export async function GET(request: Request) {
  if (!isFbExtensionRequest(request)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  // The bot is stopped from the site: nothing goes up in the group, the posts wait.
  const { share, waitMinutes } = (await isFbBotPaused()) ? { share: null, waitMinutes: 0 } : await nextFbShare();
  return Response.json(
    {
      ok: true,
      group: site.facebookUrl.replace(/\/+$/, "") + "/",
      share: share && { ...share, photo: `/api/fb/shares/${share.id}/photo`, fileName: `${share.slug.slice(0, 60)}.jpg` },
      waitMinutes,
    },
    { headers: noStore },
  );
}

const schema = z.object({
  id: z.number().int().positive(),
  /** "posting" (about to press „Публикуване“), "posted", or in a word why not ("no-composer", "no-photo", …). */
  outcome: z.string().regex(/^[a-z-]{2,40}$/),
  postUrl: z.string().max(300).nullable().optional(),
  detail: z.string().max(120).optional(),
});

/** The extension reports how one post went. */
export async function POST(request: Request) {
  if (!isFbExtensionRequest(request)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, error: "bad request" }, { status: 400 });
  try {
    await reportFbShare(parsed.data.id, parsed.data.outcome, parsed.data.postUrl, parsed.data.detail);
    return Response.json({ ok: true });
  } catch (e) {
    console.error("fb share report failed", e);
    return Response.json({ ok: false, error: "failed" }, { status: 500 });
  }
}
