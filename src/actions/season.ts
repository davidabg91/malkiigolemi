"use server";

import { refresh, updateTag } from "next/cache";
import { assertAdmin } from "@/lib/auth";
import { getCategoryTree } from "@/lib/queries";
import { BANNER_PAGES, cleanDay, type SeasonSettings } from "@/lib/season";
import { saveSeasonSettings, SEASON_TAG } from "@/lib/season-settings";

export type SeasonFormState = { ok?: boolean; error?: string; fieldErrors?: Record<string, string> } | undefined;

/** Admin → Коледа: the switches, the two dates and where the banner leads. */
export async function saveSeason(_prev: SeasonFormState, formData: FormData): Promise<SeasonFormState> {
  await assertAdmin();
  const on = (name: string) => formData.get(name) === "on";
  const fieldErrors: Record<string, string> = {};

  const until = cleanDay(String(formData.get("until") ?? ""));
  if (!until) fieldErrors.until = "Избери ден.";

  // Empty is allowed: then the shop simply promises no day.
  const orderByRaw = String(formData.get("orderBy") ?? "").trim();
  const orderBy = cleanDay(orderByRaw);
  if (orderByRaw && !orderBy) fieldErrors.orderBy = "Това не е ден от календара.";
  else if (orderBy && until && orderBy > until) fieldErrors.orderBy = "Този ден е след края на украсата.";

  const bannerLink = String(formData.get("bannerLink") ?? "");
  const allowed = new Set<string>([...BANNER_PAGES.map((p) => p.href), ...(await getCategoryTree()).map((c) => `/kategoria/${c.slug}`)]);
  if (!allowed.has(bannerLink)) fieldErrors.bannerLink = "Избери страница от списъка.";

  if (Object.keys(fieldErrors).length > 0) return { error: "Провери отбелязаните полета.", fieldErrors };

  const value: SeasonSettings = {
    enabled: on("enabled"),
    until,
    orderBy,
    snow: on("snow"),
    lights: on("lights"),
    caps: on("caps"),
    hat: on("hat"),
    banner: on("banner"),
    bannerLink,
  };
  await saveSeasonSettings(value);
  updateTag(SEASON_TAG);
  refresh();
  return { ok: true };
}
