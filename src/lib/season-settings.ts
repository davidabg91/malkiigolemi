import "server-only";
import { eq } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/db";
import { settings } from "@/db/schema";
import { DEFAULT_SEASON, parseSeason, SEASON_DESIGN, seasonOn, sofiaDay, type Season, type SeasonSettings } from "./season";

const KEY = "season";
/** Saving the settings in the admin drops this, so the shop changes at once. */
export const SEASON_TAG = "season";

/** The settings as the admin saved them. */
export async function getSeasonSettings(): Promise<SeasonSettings> {
  const [row] = await db.select().from(settings).where(eq(settings.key, KEY)).limit(1);
  if (!row) return DEFAULT_SEASON;
  try {
    return parseSeason(JSON.parse(row.value));
  } catch {
    return DEFAULT_SEASON;
  }
}

export async function saveSeasonSettings(value: SeasonSettings) {
  const json = JSON.stringify({ ...value, design: SEASON_DESIGN });
  await db.insert(settings).values({ key: KEY, value: json }).onConflictDoUpdate({ target: settings.key, set: { value: json } });
}

/**
 * What the shop shows today. Kept for an hour, so the decoration goes away by itself within an hour of
 * its last day ending, and the order-by line within an hour of that day ending.
 */
export async function getSeason(): Promise<Season> {
  "use cache";
  cacheLife("hours");
  cacheTag(SEASON_TAG);
  return seasonOn(await getSeasonSettings(), sofiaDay());
}
