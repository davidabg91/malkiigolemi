import type { Order } from "@/db/schema";
import { dayMonth } from "./format";
import { cleanDay, daysBetween } from "./season";

/**
 * The day an order is to be sent on, as agreed with the customer ("2026-12-31", always a day in Bulgaria). "Today" is
 * passed in (sofiaDay in lib/season.ts), so that a page counts with one and the same day. Works in the browser too.
 */

const WEEKDAYS = ["неделя", "понеделник", "вторник", "сряда", "четвъртък", "петък", "събота"];
const weekday = (day: string) => WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()];

/** The day so many days later. */
export function addDays(day: string, days: number) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** The first Monday after a day. */
export const nextMonday = (day: string) => addDays(day, ((8 - new Date(`${day}T00:00:00Z`).getUTCDay()) % 7) || 7);

/** The furthest day an order can be put off to: a slip of the finger in the year would hide it for good. */
export const MAX_DAYS_AHEAD = 365;

/** A day that can be chosen now, or what is wrong with it. */
export function checkShipDay(value: unknown, today: string): { ok: true; day: string } | { ok: false; error: string } {
  const day = cleanDay(value);
  if (!day) return { ok: false, error: "Избери дата." };
  const ahead = daysBetween(today, day);
  if (ahead < 0) return { ok: false, error: "Тази дата вече е минала. Избери днес или по-късна." };
  if (ahead > MAX_DAYS_AHEAD) return { ok: false, error: "Датата е твърде далеч. Провери годината." };
  return { ok: true, day };
}

/** "петък, 2 януари"; near days as people say them: "днес, 29 декември", "утре, 30 декември". */
export function shipDayName(day: string, today: string) {
  const ahead = daysBetween(today, day);
  const near = ahead === -1 ? "вчера" : ahead === 0 ? "днес" : ahead === 1 ? "утре" : weekday(day);
  return `${near}, ${dayMonth(day)}${day.slice(0, 4) === today.slice(0, 4) || Math.abs(ahead) < 90 ? "" : ` ${day.slice(0, 4)} г.`}`;
}

export type ShipDue = "late" | "today" | "later";
export const shipDue = (day: string, today: string): ShipDue => (day < today ? "late" : day === today ? "today" : "later");

/** Whether an order still waits to be sent on its day: neither on its way or cancelled, nor put ready in the shop already. */
export const waitsForShipDay = (o: Pick<Order, "shipOn" | "status" | "readyAt">) => o.shipOn != null && (o.status === "new" || o.status === "confirmed") && !o.readyAt;

/** "от 1 ден", "от 3 дни": how long an order is late. */
export function lateBy(day: string, today: string) {
  const days = daysBetween(day, today);
  return days === 1 ? "от 1 ден" : `от ${days} дни`;
}

export const MAX_ADMIN_NOTE = 1000;
