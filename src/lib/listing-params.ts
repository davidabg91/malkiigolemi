import { SORTS, type SortKey } from "./listing";

/** What a list of products is narrowed by, as it stands in the page's address. */
export type SearchParams = Record<string, string | string[] | undefined>;

/** The address parameters that change which products a list shows, or in what order. */
export const FILTER_KEYS = ["cat", "brand", "origin", "min", "max", "only", "sort"] as const;

export const oneParam = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const list = (v: string | string[] | undefined) =>
  oneParam(v)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 30);
const euros = (v: string | string[] | undefined) => {
  const n = Number(oneParam(v));
  return oneParam(v) !== "" && Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
};

export function parseFilters(sp: SearchParams) {
  const sort = oneParam(sp.sort);
  return {
    categories: list(sp.cat),
    brands: list(sp.brand),
    // A country is its two-letter code; an origin outside the list is the text itself.
    origins: list(sp.origin).map((o) => (/^[a-z]{2}$/i.test(o) ? o.toUpperCase() : o)),
    min: euros(sp.min),
    max: euros(sp.max),
    only: list(sp.only).filter((k) => k === "now" || k === "promo" || k === "new"),
    sort: (sort in SORTS ? sort : "popular") as SortKey,
    page: Math.max(1, Math.floor(Number(oneParam(sp.page))) || 1),
  };
}

/** The same for the database: prices in cents. */
export function toListingFilters(f: ReturnType<typeof parseFilters>) {
  return { ...f, min: f.min != null ? f.min * 100 : undefined, max: f.max != null ? f.max * 100 : undefined };
}
