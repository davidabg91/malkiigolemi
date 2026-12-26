import { ownColorPrice } from "./product-colors";

const eur = new Intl.NumberFormat("bg-BG", {
  style: "currency",
  currency: "EUR",
  minimumFractionDigits: 2,
});

/** Formats euro cents, e.g. 248 → "2,48 €". */
export function formatPrice(cents: number) {
  return eur.format(cents / 100);
}

/** Reads a sum typed by a person, "12,50" or "12.5 €", into euro cents; null when it is not a sum. */
export function parseEuro(raw: string) {
  const s = raw.replace(/[\s€]/g, "").replace(",", ".");
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

export function discountPercent(price: number, oldPrice: number | null | undefined) {
  if (!oldPrice || oldPrice <= price) return 0;
  return Math.round((1 - price / oldPrice) * 100);
}

// Bulgarian time by name: the server runs on UTC.
const dateFmt = new Intl.DateTimeFormat("bg-BG", {
  timeZone: "Europe/Sofia",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatDate(d: Date | number) {
  return dateFmt.format(d);
}

const dayFmt = new Intl.DateTimeFormat("bg-BG", { timeZone: "Europe/Sofia", day: "numeric", month: "long" });
const hourFmt = new Intl.DateTimeFormat("bg-BG", { timeZone: "Europe/Sofia", hour: "2-digit", minute: "2-digit", hour12: false });

const fullDayFmt = new Intl.DateTimeFormat("bg-BG", { timeZone: "Europe/Sofia", day: "numeric", month: "long", year: "numeric" });

/** A day with its year, e.g. "23 март 2027 г.". */
export function formatDay(d: Date | number) {
  return fullDayFmt.format(d);
}

/** A day of this year, e.g. "29 декември"; also from a calendar day "2026-12-29". */
export function dayMonth(d: Date | string) {
  return dayFmt.format(typeof d === "string" ? new Date(`${d}T12:00:00Z`) : d);
}

/** A near date the way people say it: "днес, 09:40", "утре, 08:40", "21 декември, 18:05". */
export function dayAndTime(d: Date, now: Date) {
  const day = dayFmt.format(d);
  const near = (["вчера", "днес", "утре"] as const).find((_, i) => dayFmt.format(now.getTime() + (i - 1) * 86_400_000) === day);
  return `${near ?? day}, ${hourFmt.format(d).replace(/[^\d:].*$/, "")}`;
}

/** "2-ра поръчка", "7-ма поръчка", "11-та поръчка". */
export function nthOrder(n: number) {
  const last = n % 100 > 10 && n % 100 < 20 ? 0 : n % 10;
  return `${n}-${last === 1 ? "ва" : last === 2 ? "ра" : last === 7 || last === 8 ? "ма" : "та"} поръчка`;
}

/** The address that dials a phone number as people write it; of two numbers the first. Null for what cannot be dialled. */
export function phoneHref(phone: string) {
  const first = phone.split(/[,;/]|\sи\s/).find((p) => p.replace(/\D/g, "").length >= 5);
  return first ? `tel:${first.replace(/[^+\d]/g, "")}` : null;
}

const stampFmt = new Intl.DateTimeFormat("bg-BG", {
  timeZone: "Europe/Sofia",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

/** Exact Bulgarian date and time, e.g. "13.11.2026 г., 15:42:07", for records such as a withdrawal. */
export function formatTimestamp(d: Date | number) {
  return stampFmt.format(d);
}

/**
 * Price for one unit, taking the "buy N or more" price into account. A colour (or size) with a price of
 * its own always costs that price: the price for quantity is the product's, not the colour's.
 */
export function unitPriceFor(
  item: Parameters<typeof ownColorPrice>[0] & { bulkMinQty?: number | null; bulkPrice?: number | null },
  qty: number,
  color?: string | null,
) {
  const own = ownColorPrice(item, color);
  if (own) return own.price;
  if (item.bulkMinQty && item.bulkPrice && qty >= item.bulkMinQty) return item.bulkPrice;
  return item.price;
}
