/** "12,40,7" from an address as numbers; anything else in it is dropped. */
export const idList = (v: string | null, max = 60) =>
  (v ?? "")
    .split(",")
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, max);

/** A whole number from an address, 0 when it is missing or not one. */
export const wholeNumber = (v: string | null) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? Math.min(n, 1_000_000) : 0;
};
