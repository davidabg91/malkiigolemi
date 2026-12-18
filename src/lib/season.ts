/**
 * The Christmas decoration (Админ → Коледа): what the admin chooses, and what the shop shows on a given day.
 * No server code here, so the admin form and the shop's own components can both use it.
 */
export type SeasonSettings = {
  /** The main switch. */
  enabled: boolean;
  /** The last day the decoration is shown, "2027-01-07" in Bulgarian time; it goes away by itself after it. */
  until: string;
  /** The last day to order for delivery before Christmas; "" while the shop has not promised one. */
  orderBy: string;
  snow: boolean;
  lights: boolean;
  caps: boolean;
  /** The logo with the two Santas and the present. */
  hat: boolean;
};

export const DEFAULT_SEASON: SeasonSettings = {
  enabled: true,
  until: "2027-01-07",
  orderBy: "",
  snow: true,
  lights: true,
  caps: false,
  hat: true,
};

/** What the shop shows right now. With `active` false every part is off. */
export type Season = {
  active: boolean;
  snow: boolean;
  lights: boolean;
  caps: boolean;
  hat: boolean;
  /** The last day to order for Christmas, while it has not passed; otherwise null. */
  orderBy: string | null;
  /** The same day as people read it: "19 декември". */
  orderByLabel: string | null;
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** "2026-12-19" when it is a real calendar day, otherwise "". */
export function cleanDay(value: unknown): string {
  if (typeof value !== "string" || !DAY.test(value)) return "";
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? "" : value;
}

const sofiaDayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia", year: "numeric", month: "2-digit", day: "2-digit" });

/** Today's date in Bulgaria as "2026-12-19": the shop's day, whatever the server's or the phone's clock zone is. */
export function sofiaDay(now: Date = new Date()) {
  return sofiaDayFmt.format(now);
}

/** Whole days from one "YYYY-MM-DD" to another; negative when `to` is earlier. */
export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

const MONTHS = ["януари", "февруари", "март", "април", "май", "юни", "юли", "август", "септември", "октомври", "ноември", "декември"];

/** "2026-12-19" → "19 декември". */
export function dayLabel(day: string) {
  const [, m, d] = day.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

/** How long is left to order, as the top bar says it. Null once the day has passed. */
export function daysLeftLabel(orderBy: string, today: string) {
  const left = daysBetween(today, orderBy);
  if (left < 0) return null;
  if (left === 0) return "последен ден";
  return left === 1 ? "още 1 ден" : `още ${left} дни`;
}

/**
 * Saved next to the settings since the warm design (December 2026). Its owner drew it without snow
 * lying on the buttons and cards, so that switch counts as off if it was saved before, until it is switched on again.
 */
export const SEASON_DESIGN = 2;

/** Saved settings may be older than the code: every missing or odd field falls back to its default. */
export function parseSeason(raw: unknown): SeasonSettings {
  const v = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const current = v.design === SEASON_DESIGN;
  const flag = (key: keyof SeasonSettings) => (typeof v[key] === "boolean" ? (v[key] as boolean) : (DEFAULT_SEASON[key] as boolean));
  return {
    enabled: flag("enabled"),
    until: cleanDay(v.until) || DEFAULT_SEASON.until,
    orderBy: cleanDay(v.orderBy),
    snow: flag("snow"),
    lights: flag("lights"),
    caps: current && flag("caps"),
    hat: flag("hat"),
  };
}

/** The settings as they apply on `today`: off after the last day, and no deadline once it has passed. */
export function seasonOn(s: SeasonSettings, today: string): Season {
  const active = s.enabled && today <= s.until;
  const orderBy = active && s.orderBy && today <= s.orderBy ? s.orderBy : null;
  return {
    active,
    snow: active && s.snow,
    lights: active && s.lights,
    caps: active && s.caps,
    hat: active && s.hat,
    orderBy,
    orderByLabel: orderBy ? dayLabel(orderBy) : null,
  };
}
