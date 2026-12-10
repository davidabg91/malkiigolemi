import { and, gte, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db";
import { fbPosts } from "@/db/schema";
import { FB_COLLECT_DAYS, fbScanDepth, isFbExtensionRequest } from "@/lib/fb-ingest";
import { revalidateTag } from "next/cache";
import { getFbOrderSettings, rereadFbClaims } from "@/lib/fb-orders";
import { CATALOG_TAG } from "@/lib/queries";
import { isFbBotPaused } from "@/lib/fb-bot";
import { inPeriods, periodBounds } from "@/lib/fb-since";
import { site } from "@/lib/site";

/**
 * What "collect from all posts" in the browser extension goes through: the group, the posts still being
 * collected from, and the ones the admin stopped (left out even when the extension finds them in the group).
 */
export async function GET(request: Request) {
  if (!isFbExtensionRequest(request)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const byItself = new URL(request.url).searchParams.get("run") === "auto";
  // The bot is stopped from the site: a run that starts by itself gets no list, so it opens nothing. One the admin starts by hand goes on.
  if (byItself && (await isFbBotPaused())) return Response.json({ ok: false, error: "paused" }, { headers: { "Cache-Control": "private, no-store" } });
  // The reading of comments has learnt something since the last run: the saved comments are read once more.
  if (await rereadFbClaims().catch((e) => (console.error("reread of fb claims failed", e), false))) revalidateTag(CATALOG_TAG, "max");
  const since = new Date(Date.now() - FB_COLLECT_DAYS * 24 * 60 * 60 * 1000);
  // Posts published outside the days collecting covers are neither followed nor opened when met in the group.
  const bounds = periodBounds((await getFbOrderSettings()).periods);
  const [followed, closed] = await Promise.all([
    db
      .select({ fbId: fbPosts.fbId, url: fbPosts.url, postedAt: fbPosts.postedAt, createdAt: fbPosts.createdAt })
      .from(fbPosts)
      .where(and(isNotNull(fbPosts.fbId), isNull(fbPosts.closedAt), gte(fbPosts.createdAt, since))),
    db.select({ fbId: fbPosts.fbId }).from(fbPosts).where(and(isNotNull(fbPosts.fbId), isNotNull(fbPosts.closedAt))),
  ]);
  const isOld = (p: (typeof followed)[number]) => !inPeriods((p.postedAt ?? p.createdAt).getTime(), bounds);
  const open = followed.filter((p) => !isOld(p)).map((p) => ({ fbId: p.fbId, url: p.url }));
  // How far down the group's feed the walk must go (milliseconds): see fbScanDepth.
  const scanTo = await fbScanDepth(byItself);
  return Response.json(
    { ok: true, group: site.facebookUrl, open, closed: [...closed.map((p) => p.fbId), ...followed.filter(isOld).map((p) => p.fbId)], scanTo },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
