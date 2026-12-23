import "server-only";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/db";
import { settings } from "@/db/schema";

/**
 * Paying by card inside the shop: Stripe's own form in a panel on the order's page (components/order/CardPanel.tsx)
 * instead of a trip to Stripe's page. It needs Stripe's publishable key, which is no secret (every browser that pays
 * gets it) and is typed in Админ → Плащания. Without it, and on phones too old for the panel, customers go to Stripe's
 * page as before.
 */
const KEY = "stripe_panel_key";

/** The mode of a Stripe key: a live panel cannot show a test payment, nor the other way round. */
const modeOf = (key: string | undefined) => /^(?:pk|sk|rk)_(live|test)_/.exec(key ?? "")?.[1];

/** What is wrong with a key typed by the admin; null when it can be used. */
export function panelKeyProblem(key: string): string | null {
  if (/^(sk|rk)_/.test(key)) return "Това е тайният ключ. Не го слагай никъде в сайта. Трябва публичният, който започва с pk_live_.";
  if (!/^pk_(live|test)_[A-Za-z0-9]{16,250}$/.test(key)) return "Ключът не изглежда цял. Копирай го от Stripe, започва с pk_live_.";
  if (modeOf(key) !== modeOf(process.env.STRIPE_SECRET_KEY)) return modeOf(key) === "test" ? "Това е ключ за проби. Трябва истинският, който започва с pk_live_." : "Сайтът сега е с ключ за проби, а този е истински.";
  return null;
}

/** The key the panel opens with, or null while the panel is off. */
export async function panelKey(): Promise<string | null> {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, KEY)).limit(1);
  return row && !panelKeyProblem(row.value) ? row.value : null;
}

/** Turns the panel on with this key, or off with null. */
export async function savePanelKey(value: string | null) {
  if (value === null) await db.delete(settings).where(eq(settings.key, KEY));
  else await db.insert(settings).values({ key: KEY, value }).onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
}

/** Stripe's panel needs iOS 17 or Safari 17; its own page works on older ones too. */
export function panelWorksOn(userAgent: string): boolean {
  const version = /\((?:iPhone|iPad|iPod)[^)]*? OS (\d+)_/.exec(userAgent)?.[1] ?? /Macintosh.* Version\/(\d+)[\d.]* Safari/.exec(userAgent)?.[1];
  return !version || Number(version) >= 17;
}

/** The key for the browser that is asking now; null when it has to go to Stripe's page. */
export async function panelKeyHere(): Promise<string | null> {
  if (!panelWorksOn((await headers()).get("user-agent") ?? "")) return null;
  return panelKey();
}
