import { z } from "zod";
import { fbQueue, isFbExtensionRequest } from "@/lib/fb-ingest";

const schema = z.object({
  /** The posts the extension met walking down the group, with the date each one shows ("16 ч", "3 д"). */
  posts: z
    .array(
      z.object({
        fbId: z.string().regex(/^\d{5,32}$/),
        url: z.string().max(300).regex(/^https:\/\/(www\.|web\.)?facebook\.com\/groups\//),
        stamp: z.string().max(80).default(""),
        /** How many comments the feed showed under it; -1 when commenting is off; null when it did not say exactly (from version 1.8.0 on). */
        comments: z.number().int().min(-1).max(1000000).nullable().default(null),
      }),
    )
    .max(3000),
  /**
   * True when the walk got down to posts older than the day the site asked for (version 1.8.0 on); then the posts
   * it did not meet are not in the periods, or no longer in the group.
   */
  complete: z.boolean().default(false),
});

/**
 * "Collect from all posts": the extension says which posts it met in the group, and the site answers which ones
 * to open: without the stopped ones, the ones published outside the days collecting covers and the ones without new
 * comments, plus the ones it still follows when the walk did not get far enough.
 */
export async function POST(request: Request) {
  if (!isFbExtensionRequest(request)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, error: "bad request" }, { status: 400 });
  try {
    return Response.json({ ok: true, ...(await fbQueue(parsed.data.posts, parsed.data.complete)) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    console.error("fb queue failed", e);
    return Response.json({ ok: false, error: "failed" }, { status: 500 });
  }
}
