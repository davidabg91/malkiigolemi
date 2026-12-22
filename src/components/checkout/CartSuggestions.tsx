"use client";

import { Check, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ProductVisual } from "@/components/product/PackShot";
import { formatPrice } from "@/lib/format";
import { freeOffers } from "@/lib/free-delivery";
import type { ProductCardData } from "@/lib/queries";
import { FREE_SHIPPING_FROM } from "@/lib/site";
import { cartTotals, useCart } from "@/lib/store";

/**
 * A row of small things to add with one tap, in the cart and the cart drawer (never at the checkout). It is
 * chosen once, when the cart is opened: a row that changed after each tap would put another product under the finger.
 */
export function CartSuggestions({ onNavigate, className = "" }: { onNavigate?: () => void; className?: string }) {
  const add = useCart((s) => s.add);
  const items = useCart((s) => s.items);
  // null = on its way.
  const [offered, setOffered] = useState<ProductCardData[] | null>(null);
  const { subtotal } = cartTotals(items);
  const toFree = freeOffers(items).length > 0 ? 0 : FREE_SHIPPING_FROM - subtotal;

  // Also runs when a cart page left behind is shown again.
  useEffect(() => {
    const ctrl = new AbortController();
    const now = useCart.getState().items;
    const missing = freeOffers(now).length > 0 ? 0 : Math.max(0, FREE_SHIPPING_FROM - cartTotals(now).subtotal);
    fetch(`/api/suggest?cart=${[...new Set(now.map((i) => i.id))].join(",")}&missing=${missing}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : []))
      .then(setOffered)
      .catch(() => !ctrl.signal.aborted && setOffered([]));
    return () => ctrl.abort();
  }, []);

  if (offered?.length === 0) return null;

  return (
    <section aria-label="Предложения към поръчката" className={className}>
      <h3 className="text-sm font-semibold">{toFree > 0 ? "Избери още нещо до безплатната доставка" : "Добави още нещо към поръчката"}</h3>
      <ul className="no-scrollbar -mx-5 mt-2 flex snap-x scroll-px-5 gap-2 overflow-x-auto px-5 pb-0.5 sm:-mx-6 sm:scroll-px-6 sm:px-6">
        {offered === null
          ? [0, 1, 2].map((i) => <li key={i} className="h-[4.5rem] w-60 shrink-0 animate-pulse rounded-2xl bg-sand" aria-hidden />)
          : offered.map((p) => {
              const inCart = items.some((i) => i.id === p.id);
              return (
                <li key={p.id} className="flex h-[4.5rem] w-60 shrink-0 snap-start items-center gap-2 rounded-2xl border border-line bg-paper p-1.5">
                  <Link href={`/produkt/${p.slug}`} onClick={onNavigate} className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#efefed]">
                      <ProductVisual product={p} size={64} className="h-full w-full" />
                    </span>
                    <span className="min-w-0">
                      <span className="line-clamp-2 text-xs font-medium leading-tight">{p.name}</span>
                      <span className="mt-0.5 block text-sm font-bold tabular-nums text-tomato">{formatPrice(p.price)}</span>
                    </span>
                  </Link>
                  <button
                    type="button"
                    disabled={inCart}
                    onClick={() => add(p)}
                    className={`grid h-11 w-11 shrink-0 place-items-center rounded-full transition active:scale-95 ${inCart ? "bg-[#e4f6ea] text-[#14693a]" : "bg-ink text-white hover:brightness-125"}`}
                    aria-label={inCart ? `Добавено: ${p.name}` : `Добави в количката: ${p.name}, ${formatPrice(p.price)}`}
                  >
                    {inCart ? <Check className="h-5 w-5" aria-hidden /> : <Plus className="h-5 w-5" aria-hidden />}
                  </button>
                </li>
              );
            })}
      </ul>
    </section>
  );
}
