"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { BandHeading } from "@/components/BandHeading";
import { btn } from "@/components/ui";
import type { ProductCardData } from "@/lib/queries";
import { useRecent } from "@/lib/store";
import { ProductCard } from "./ProductCard";
import { EXPLORE_PAGE, productGrid } from "./product-grid";

/**
 * „Разгледай още от магазина“ at the end of a product's page: products from every category, more of them with a
 * button (not by themselves, so the foot of the page can be reached). Loaded when the customer gets near it, so
 * the page itself stays light. `not` are the products already on the page.
 */
export function Explore({ not }: { not: number[] }) {
  const root = useRef<HTMLElement>(null);
  const [items, setItems] = useState<ProductCardData[]>([]);
  const [state, setState] = useState<"waiting" | "loading" | "more" | "end" | "failed">("waiting");
  // Fixed with the first load: the pages that follow count on the same list.
  const skipIds = useRef<string>(undefined);

  const pages = useRef(0);
  const load = useCallback(
    async () => {
      setState("loading");
      skipIds.current ??= [...new Set([...not, ...useRecent.getState().items.map((p) => p.id)])].join(",");
      try {
        const res = await fetch(`/api/explore?skip=${pages.current * EXPLORE_PAGE}&not=${skipIds.current}`);
        if (!res.ok) throw new Error();
        const next: { items: ProductCardData[]; more: boolean } = await res.json();
        pages.current++;
        // A product put on sale meanwhile moves the rest along: nothing is shown twice.
        setItems((old) => [...old, ...next.items.filter((p) => !old.some((o) => o.id === p.id))]);
        setState(next.more ? "more" : "end");
      } catch {
        setState("failed");
      }
    },
    [not],
  );

  const started = useRef(false);
  useEffect(() => {
    if (!root.current || started.current) return;
    const near = new IntersectionObserver(
      (seen) => {
        if (started.current || !seen.some((e) => e.isIntersecting)) return;
        started.current = true;
        near.disconnect();
        void load();
      },
      { rootMargin: "600px 0px" },
    );
    near.observe(root.current);
    return () => near.disconnect();
  }, [load]);

  // Nothing else on sale: no heading over an empty place.
  if (state === "end" && items.length === 0) return null;

  return (
    <section ref={root} aria-labelledby="explore-heading" className="max-lg:pt-6">
      <BandHeading id="explore-heading" lead="Разгледай още" title="от магазина" />
      <ul className={productGrid} aria-busy={state === "loading"}>
        {items.map((p) => (
          <li key={p.id}>
            <ProductCard product={p} />
          </li>
        ))}
        {items.length === 0 && state !== "failed" && [0, 1, 2, 3].map((i) => <li key={i} className="h-64 animate-pulse rounded-card bg-sand" aria-hidden />)}
      </ul>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        {(state === "more" || state === "failed" || (state === "loading" && items.length > 0)) && (
          <button type="button" onClick={() => void load()} disabled={state === "loading"} className={btn.primary}>
            {state === "loading" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {state === "failed" ? "Опитай пак" : "Покажи още"}
          </button>
        )}
        <Link href="/produkti" className={btn.ghost}>
          Всички продукти
        </Link>
      </div>
    </section>
  );
}
