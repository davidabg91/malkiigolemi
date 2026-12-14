import "server-only";
import { and, desc, eq, inArray, lt, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { fbEvents, fbMessages, orders, settings } from "@/db/schema";
import { isFbBotPaused } from "./fb-bot";
import type { FbLiveState } from "./fb-live-text";
import { getFbExtensionState, OPEN_MESSAGE } from "./fb-monitor";

/**
 * What the bot is doing at this moment: the extension tells every step it takes (POST /api/fb/live), and the window
 * „Какво прави ботът сега“ in Админ → От Facebook reads them back every second or two.
 *
 * Kept in `settings`: "fb_seen", when the extension last asked for work (every 15 seconds while Chrome is open), and
 * "fb_go", when an admin last asked for messages to go out now; the extension drops its own waiting when that changes.
 */
const SEEN = "fb_seen";
const GO = "fb_go";
const KEEP_EVENTS = 300;
/** Steps that only count up: the newest takes the place of the one before it, so they do not push the rest out. */
const COUNTING = ["scan", "post", "msg-hidden"];

const put = async (key: string, value: string) => {
  await db
    .insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
};
/** Did not go out for sure: "unsure" may have. */
const MAY_REPEAT = sql`coalesce(${fbMessages.error}, '') not like 'unsure%'`;
const numbers = async (...keys: string[]) => {
  const rows = await db.select({ key: settings.key, value: settings.value }).from(settings).where(inArray(settings.key, keys));
  return keys.map((k) => Number(rows.find((r) => r.key === k)?.value) || null);
};

/** The extension asked for work: Chrome is open, with a connection. */
export const fbBotSeen = () => put(SEEN, String(Date.now()));

export const fbGoStamp = async () => (await numbers(GO))[0];

/** An admin wants the waiting messages written now, whatever the extension is waiting for. */
export const fbGoNow = () => put(GO, String(Date.now()));

export const fbLiveSchema = z.object({
  events: z
    .array(
      z.object({
        code: z.string().regex(/^[a-z-]{2,30}$/),
        name: z.string().max(120).optional(),
        n: z.number().int().min(0).max(1000000).optional(),
        of: z.number().int().min(0).max(1000000).optional(),
        detail: z.string().max(200).optional(),
      }),
    )
    .min(1)
    .max(30),
});

/** `fromBot`: told by the extension (so it is there), not by a button in the admin. */
export async function saveFbEvents(events: z.infer<typeof fbLiveSchema>["events"], fromBot = true) {
  if (fromBot) await fbBotSeen();
  let last = (await db.select().from(fbEvents).orderBy(desc(fbEvents.id)).limit(1))[0];
  for (const { code, ...data } of events) {
    const row = { code, data, at: Date.now() };
    if (last && last.code === code && COUNTING.includes(code)) {
      await db.update(fbEvents).set({ data, at: row.at }).where(eq(fbEvents.id, last.id));
    } else [last] = await db.insert(fbEvents).values(row).returning();
  }
  if (last) await db.delete(fbEvents).where(lt(fbEvents.id, last.id - KEEP_EVENTS));
}

export async function fbLiveState(): Promise<FbLiveState> {
  const [[seenAt], state, paused, counts, events] = await Promise.all([
    numbers(SEEN),
    getFbExtensionState(),
    isFbBotPaused(),
    db
      .select({ status: fbMessages.status, n: sql<number>`count(*)`, again: sql<number>`sum(case when ${MAY_REPEAT} then 1 else 0 end)` })
      .from(fbMessages)
      .innerJoin(orders, eq(orders.id, fbMessages.orderId))
      .where(OPEN_MESSAGE)
      .groupBy(fbMessages.status),
    db.select().from(fbEvents).orderBy(desc(fbEvents.id)).limit(60),
  ]);
  const row = (status: string) => counts.find((c) => c.status === status);
  const of = (status: string) => Number(row(status)?.n ?? 0);
  return { now: Date.now(), seenAt, version: state?.version ?? null, paused, waiting: of("pending"), failed: of("failed"), again: Number(row("failed")?.again ?? 0), events };
}

/**
 * „Опитай пак“: the messages that did not go out wait to be written again, as a new request of the admin. One the page
 * may have sent already ("unsure") is left alone, so nobody gets it twice.
 */
export async function retryFailedMessages() {
  const rows = await db
    .select({ id: fbMessages.id })
    .from(fbMessages)
    .innerJoin(orders, eq(orders.id, fbMessages.orderId))
    .where(and(OPEN_MESSAGE, eq(fbMessages.status, "failed"), MAY_REPEAT));
  if (rows.length === 0) return 0;
  const again = await db
    .update(fbMessages)
    .set({ status: "pending", error: null, byHand: true })
    .where(
      and(
        inArray(
          fbMessages.id,
          rows.map((r) => r.id),
        ),
        ne(fbMessages.status, "sent"),
      ),
    )
    .returning({ id: fbMessages.id });
  return again.length;
}
