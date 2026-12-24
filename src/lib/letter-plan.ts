import { sofiaDay } from "./season";
import { sofiaInputToDate } from "./time";

/**
 * The rules of the weekly letter (Админ → Седмично писмо) that need no database: when it goes out, to whom, and what
 * the admin can set. The admin screen and the sending itself (lib/letters.ts) both read them from here.
 */

/** It goes out on Tuesdays from this hour, Bulgarian time, and no letter is ever sent after the later one. */
export const LETTER_HOUR = 10;
export const LETTER_LAST_HOUR = 20;

/**
 * Brevo's free plan takes 300 letters a day, the order e-mails among them, so the weekly letter leaves room: at most
 * this many a day, unless the admin says otherwise. The rest go on the next days.
 */
export const LETTER_PER_DAY = 200;
export const LETTER_PER_DAY_LIMITS = [20, 20_000] as const;

/** An order counts as made because of the letter when it comes within this many days of opening a link in it. */
export const LETTER_ORDER_DAYS = 7;

/** With fewer products than this the letter is not worth sending, and waits for more. */
export const LETTER_LEAST_PRODUCTS = 3;

/**
 * kept: whoever has an order that is neither cancelled nor waiting for its payment; all: every order whatever became of
 * it. The owner chose "kept" (24.12.2026): the law lets a shop write unasked only to those who have really bought.
 */
export const LETTER_AUDIENCES = ["kept", "all"] as const;
export type LetterAudience = (typeof LETTER_AUDIENCES)[number];

/** What the admin chose for the next letter. A list that is null is chosen by itself. */
export type LetterPicks = {
  promo: number[] | null;
  fresh: number[] | null;
  /** Taken out by the admin, so not offered again for this letter. */
  not: number[];
};
export const NO_PICKS: LetterPicks = { promo: null, fresh: null, not: [] };

export type LetterSettings = {
  enabled: boolean;
  /** When it was switched on, in milliseconds: a Tuesday that had already begun by then is let go. */
  enabledAt: number;
  audience: LetterAudience;
  perDay: number;
  picks: LetterPicks;
  /** The next letter's subject, typed by the admin; "" when it is written by itself. */
  subject: string;
};

export const DEFAULT_LETTER: LetterSettings = { enabled: false, enabledAt: 0, audience: "kept", perDay: LETTER_PER_DAY, picks: NO_PICKS, subject: "" };
export const LETTER_SUBJECT_LENGTH = 90;

const ids = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((n): n is number => Number.isInteger(n) && n > 0))].slice(0, 200) : null);

/** The saved settings, whatever is missing or broken in them replaced by the usual. */
export function parseLetterSettings(raw: unknown): LetterSettings {
  const v = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const picks = (v.picks && typeof v.picks === "object" ? v.picks : {}) as Record<string, unknown>;
  const perDay = Math.round(Number(v.perDay));
  return {
    enabled: v.enabled === true,
    enabledAt: Number(v.enabledAt) || 0,
    audience: v.audience === "all" ? "all" : "kept",
    perDay: perDay >= LETTER_PER_DAY_LIMITS[0] && perDay <= LETTER_PER_DAY_LIMITS[1] ? perDay : LETTER_PER_DAY,
    picks: { promo: ids(picks.promo), fresh: ids(picks.fresh), not: ids(picks.not) ?? [] },
    subject: typeof v.subject === "string" ? v.subject.replace(/\s+/g, " ").trim().slice(0, LETTER_SUBJECT_LENGTH) : "",
  };
}

const asDate = (day: string) => new Date(`${day}T00:00:00Z`);
export function addDays(day: string, n: number) {
  return new Date(asDate(day).getTime() + n * 86_400_000).toISOString().slice(0, 10);
}
/** The moment a Tuesday's letter begins to go out. */
export const letterStart = (day: string) => sofiaInputToDate(`${day}T${String(LETTER_HOUR).padStart(2, "0")}:00`)!;

const hourFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Sofia", hour: "2-digit", hour12: false });
const hourIn = (now: Date) => Number(hourFmt.format(now)) % 24;
/** Whether letters may go out at this hour at all. */
export const sendingHours = (now: Date) => hourIn(now) >= LETTER_HOUR && hourIn(now) < LETTER_LAST_HOUR;

/** The last Tuesday whose letter has already begun; its letter may go on until the next one begins. */
export function currentLetterDay(now: Date) {
  const today = sofiaDay(now);
  const sinceTuesday = (asDate(today).getUTCDay() + 5) % 7;
  const tuesday = addDays(today, -sinceTuesday);
  return now < letterStart(tuesday) ? addDays(tuesday, -7) : tuesday;
}

/** Whether a new letter may begin now: on the Tuesday itself, and only if it was already switched on in the morning. */
export function mayBegin(now: Date, enabledAt: number) {
  const day = currentLetterDay(now);
  return sofiaDay(now) === day && sendingHours(now) && enabledAt <= letterStart(day).getTime();
}

/** The Tuesday of the next letter that has not begun; `lastDay` is the last one that has. */
export function nextLetterDay(now: Date, enabledAt: number, lastDay: string | null) {
  const day = currentLetterDay(now);
  return mayBegin(now, enabledAt) && lastDay !== day ? day : addDays(day, 7);
}

/**
 * An e-mail address as the list knows it, so that one person written in two ways is one: no spaces, small letters.
 * Null for what cannot be an address.
 */
export function letterAddress(raw: string | null | undefined): string | null {
  const email = (raw ?? "").replace(/\s+/g, "").toLowerCase();
  return email.length <= 254 && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(email) && !email.includes("..") ? email : null;
}
