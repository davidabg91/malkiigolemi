import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { settings } from "@/db/schema";

/**
 * The bot's main switch (Админ → От Facebook, „Спри бота“ at the top). While it is stopped the site gives the
 * browser extension nothing to do by itself: no list of posts for a run that starts by itself, no messages to write,
 * no products to put up in the group. So it works from any device and with the extension as it is installed; the
 * extension stays in Chrome. What the admin starts by hand in the group (the round button) still works.
 */
const KEY = "fb_bot";

export async function isFbBotPaused(): Promise<boolean> {
  const [row] = await db.select().from(settings).where(eq(settings.key, KEY)).limit(1);
  if (!row) return false;
  try {
    return Boolean((JSON.parse(row.value) as { paused?: boolean }).paused);
  } catch {
    return false;
  }
}

export async function setFbBotPaused(paused: boolean) {
  const json = JSON.stringify({ paused });
  await db
    .insert(settings)
    .values({ key: KEY, value: json })
    .onConflictDoUpdate({ target: settings.key, set: { value: json, updatedAt: new Date() } });
}
