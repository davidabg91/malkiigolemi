import { matchColor } from "./product-colors";

/**
 * How many pieces of a product the site may still sell. The admin types the number on the product; a product without
 * a number is sold without a limit. A product sold in several colours, sizes or flavours has a number for each.
 *
 * The count is the site's alone: orders from the Facebook group and the group's bot neither read it nor lower it, so
 * a product sold out here can still be ordered there. Nothing in lib/fb-*.ts may use this file.
 * Taking pieces for an order and giving them back is in lib/stock.ts.
 */
export type Counted = {
  onHand?: number | null;
  colorOnHand?: readonly (number | null)[] | null;
  /** A card (`colors`) or a row of the table (`colorOptions`). */
  colors?: readonly string[] | null;
  colorOptions?: readonly string[] | null;
};

/** The most the admin can type; also keeps a slip of the finger from becoming millions. */
export const MAX_ON_HAND = 99_999;

/** A count in whole pieces, or null for "not counted": nothing typed, or something that is not a count. */
export const cleanCount = (v: unknown): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 ? Math.min(v, MAX_ON_HAND) : null;

const optionsOf = (p: Counted) => p.colors ?? p.colorOptions ?? [];

/**
 * Pieces left; null = no limit. Of a product with a choice, `color` says which one; without it the answer is about
 * all of them together: a number only when every one is counted.
 */
export function leftOf(p: Counted, color?: string | null): number | null {
  const options = optionsOf(p);
  if (options.length === 0) return cleanCount(p.onHand);
  if (color != null) {
    const name = matchColor(options, color);
    return name === null ? null : cleanCount(p.colorOnHand?.[options.indexOf(name)]);
  }
  let sum = 0;
  for (let i = 0; i < options.length; i++) {
    const left = cleanCount(p.colorOnHand?.[i]);
    if (left === null) return null;
    sum += left;
  }
  return sum;
}

/** Nothing of it can be ordered on the site now: with a choice, not one of the colours. */
export const isSoldOut = (p: Counted, color?: string | null) => leftOf(p, color) === 0;

/** Whether the product, or any of its colours, has a number. */
export const isCounted = (p: Counted) =>
  optionsOf(p).length === 0 ? cleanCount(p.onHand) !== null : optionsOf(p).some((_, i) => cleanCount(p.colorOnHand?.[i]) !== null);

/**
 * The count after the admin wrote `now` where the form had shown `was`. Only the difference is applied: pieces sold
 * on the site while the form was open stay sold. Empty (null) = not counted any more.
 */
export function countAfter(current: number | null, was: number | null, now: number | null): number | null {
  if (now === null || current === null || was === null) return now === was ? current : now;
  return Math.min(MAX_ON_HAND, Math.max(0, current + now - was));
}

/** What the admin typed in a count's field: digits only, empty = not counted. */
export const parseCount = (raw: string) => (/^\s*\d+\s*$/.test(raw) ? cleanCount(Number(raw)) : null);

/** Every count of a product with what it is of (null = the product itself), as the admin fills them in. */
export const countsOf = (p: Counted): { color: string | null; count: number | null }[] =>
  optionsOf(p).length === 0 ? [{ color: null, count: cleanCount(p.onHand) }] : optionsOf(p).map((color, i) => ({ color, count: cleanCount(p.colorOnHand?.[i]) }));

/** What stands on a line that asks for more than there is. */
export const shortText = (left: number) => (left === 0 ? "Изчерпано" : left === 1 ? "Налична е само 1 бройка" : `Налични са само ${left} бр.`);
