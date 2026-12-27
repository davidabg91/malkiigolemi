"use client";

import { Loader2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ProductCard } from "@/components/product/ProductCard";
import { productGrid } from "@/components/product/product-grid";
import { btn } from "@/components/ui";
import { MOST_AT_ONCE, PER_PAGE } from "@/lib/listing";
import type { ProductCardData } from "@/lib/queries";
import { wentBack } from "@/lib/went-back";
import { SortableGrid } from "./SortableGrid";

/**
 * What was already loaded in each list, by its address, for as long as the site is open. Next keeps only the last few
 * pages as they were left; with this, going back to an older list also finds it as long as it was, at the same place.
 */
const loaded = new Map<string, ProductCardData[]>();
/** How far down each list was scrolled. */
const places = new Map<string, number>();

/**
 * The products of a list. The first ones come with the page (`ids` and `cards`); the next ones are added by
 * themselves when the customer gets near the end, until all `total` are there. `skip` is how many products of the list
 * are before the first one here: 0, except on an old address with a page number.
 */
export function EndlessGrid({
  listKey,
  query,
  nextHref,
  ids,
  cards,
  skip,
  total,
  sortable,
}: {
  /** The list's own address with its filters. */
  listKey: string;
  /** The list and its filters, as /api/listing takes them. */
  query: string;
  /** The next page as an ordinary address, for search engines and browsers without scripts. */
  nextHref: string | null;
  ids: number[];
  cards: ReactNode[];
  skip: number;
  total: number;
  sortable: boolean;
}) {
  const [added, setAdded] = useState<ProductCardData[]>(() => loaded.get(listKey) ?? []);
  const [state, setState] = useState<"idle" | "loading" | "failed" | "end">("idle");
  const root = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  /** Counts the requests, so an answer that a newer request has overtaken is dropped. */
  const turn = useRef(0);

  // A product may move between the two parts while the page is open: it is shown once.
  const first = new Set(ids);
  const extra = added.filter((p) => !first.has(p.id));
  const from = skip + ids.length;
  const more = state !== "end" && from + added.length < total;

  const fetchPart = useCallback(
    async (at: number, take: number) => {
      const res = await fetch(`/api/listing?${query}&skip=${at}&take=${take}`);
      if (!res.ok) throw new Error();
      return (await res.json()) as ProductCardData[];
    },
    [query],
  );

  const load = useCallback(async () => {
    const mine = ++turn.current;
    setState("loading");
    try {
      const next = await fetchPart(from + added.length, PER_PAGE);
      if (mine !== turn.current) return;
      const known = new Set(added.map((p) => p.id));
      const all = [...added, ...next.filter((p) => !known.has(p.id))];
      loaded.set(listKey, all);
      setAdded(all);
      // Nothing new although there should be: the list became shorter after the page was opened.
      setState(all.length === added.length ? "end" : "idle");
    } catch {
      if (mine === turn.current) setState("failed");
    }
  }, [added, fetchPart, from, listKey]);

  // Back to a list that Next no longer keeps: it is made anew, and the browser has already given up on the old place.
  useEffect(() => {
    const y = places.get(listKey);
    if (y && wentBack()) window.scrollTo({ top: y, behavior: "instant" });
    const note = () => {
      // A list left behind stays in the document, hidden, while another page is being scrolled.
      if (root.current?.offsetParent) places.set(listKey, window.scrollY);
    };
    window.addEventListener("scroll", note, { passive: true });
    return () => window.removeEventListener("scroll", note);
  }, [listKey]);

  // Near the end of the list: the next products are asked for before the customer gets there.
  useEffect(() => {
    if (!more || state !== "idle" || !end.current) return;
    const near = new IntersectionObserver((seen) => seen.some((e) => e.isIntersecting) && void load(), { rootMargin: "900px 0px" });
    near.observe(end.current);
    return () => near.disconnect();
  }, [more, state, load]);

  // The page came again from the server (somebody returned to it, or an admin changed something): what was added here
  // is asked for again as well, all at once, so that it does not show old prices or products no longer on sale.
  const fresh = useRef<number[]>(null);
  useEffect(() => {
    if (fresh.current === ids) return;
    fresh.current = ids;
    const had = loaded.get(listKey)?.length ?? 0;
    if (!had) return;
    const mine = ++turn.current;
    fetchPart(from, Math.min(Math.ceil(had / PER_PAGE) * PER_PAGE, MOST_AT_ONCE))
      .then((next) => {
        if (mine !== turn.current) return;
        loaded.set(listKey, next);
        setAdded(next);
        setState("idle");
      })
      .catch(() => {
        // The older copy stays; only a load that this one overtook has to be let go on.
        if (mine === turn.current) setState("idle");
      });
  }, [ids, from, listKey, fetchPart]);

  return (
    <div ref={root}>
      <SortableGrid ids={[...ids, ...extra.map((p) => p.id)]} cards={[...cards, ...extra.map((p) => <ProductCard key={p.id} product={p} />)]} sortable={sortable} />
      {more && (
        <div ref={end} className="mt-2 [overflow-anchor:none] sm:mt-4">
          {state === "loading" && (
            <div className={productGrid} aria-hidden>
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className={`aspect-[4/5] animate-pulse rounded-card bg-sand ${i === 2 ? "max-md:hidden" : i === 3 ? "max-xl:hidden" : ""}`} />
              ))}
            </div>
          )}
          <p className="mt-6 flex justify-center">
            {/* A link for those who come without scripts; for everyone else it does what scrolling does. */}
            <a
              href={nextHref ?? undefined}
              onClick={(e) => {
                e.preventDefault();
                if (state !== "loading") void load();
              }}
              aria-disabled={state === "loading"}
              className={btn.ghost}
            >
              {state === "loading" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {state === "failed" ? "Опитай пак" : state === "loading" ? "Зареждат се още" : "Покажи още"}
            </a>
          </p>
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {extra.length > 0 && `Показани са ${ids.length + extra.length} от ${total - skip} продукта.`}
      </p>
    </div>
  );
}
