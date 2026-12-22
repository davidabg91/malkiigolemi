"use client";

import { useEffect, useState } from "react";
import { SectionHeading } from "@/components/ui";
import type { ProductCardData } from "@/lib/queries";
import { useRecent } from "@/lib/store";
import { Carousel } from "./Carousel";
import { ProductCard } from "./ProductCard";

/**
 * Remembers the product in localStorage and shows the other recently viewed ones. The browser keeps whole
 * cards, so before any is shown the shop is asked about them: what is no longer on sale is forgotten, the
 * rest get their price of today.
 */
export function RecentlyViewed({ current }: { current: ProductCardData }) {
  const items = useRecent((s) => s.items);
  const push = useRecent((s) => s.push);
  const refresh = useRecent((s) => s.refresh);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    push(current);
    const ids = useRecent.getState().items.flatMap((p) => (p.id === current.id ? [] : [p.id]));
    if (ids.length === 0) return;
    const stop = new AbortController();
    fetch(`/api/cards?ids=${ids.join(",")}`, { signal: stop.signal })
      .then(async (res) => {
        if (!res.ok) return;
        refresh(ids, await res.json());
        setChecked(true);
      })
      // Without an answer the row stays out: a product that is gone must not be offered.
      .catch(() => {});
    return () => stop.abort();
  }, [current, push, refresh]);

  const others = checked ? items.filter((p) => p.id !== current.id) : [];
  if (others.length === 0) return null;

  return (
    <section aria-labelledby="recent-heading">
      <SectionHeading id="recent-heading" title="Последно разгледани" />
      <Carousel label="Последно разгледани продукти">
        {others.map((p) => (
          <ProductCard key={p.id} product={p} />
        ))}
      </Carousel>
    </section>
  );
}
