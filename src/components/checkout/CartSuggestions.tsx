"use client";

import { Check, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ProductVisual } from "@/components/product/PackShot";
import { formatPrice } from "@/lib/format";
import { freeOffers } from "@/lib/free-delivery";
import type { ProductCardData } from "@/lib/queries";
import { FREE_SHIPPING_FROM } from "@/lib/site";
import { cartTotals, useCart } from "@/lib/store";

/**
 * On a phone the next tile peeks in, which invites a swipe. With more room (the drawer on a computer, the cart
 * page) only whole tiles are in view and the arrows bring the next ones: a mouse cannot swipe.
 */
const TILE = "h-[4.5rem] w-52 shrink-0 snap-start rounded-2xl @sm:w-[calc((100%-0.5rem)/2)] @2xl:w-[calc((100%-1rem)/3)]";

/**
 * A row of small things to add with one tap, in the cart and the cart drawer (never at the checkout). It is
 * chosen once, when the cart is opened: a row that changed after each tap would put another product under the finger.
 */
export function CartSuggestions({ onNavigate, className = "" }: { onNavigate?: () => void; className?: string }) {
  const add = useCart((s) => s.add);
  const items = useCart((s) => s.items);
  // null = on its way.
  const [offered, setOffered] = useState<ProductCardData[] | null>(null);
  const row = useRef<HTMLUListElement>(null);
  const [more, setMore] = useState({ before: false, after: false });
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

  // Which arrows lead somewhere: after a scroll, and whenever the row's width changes.
  useEffect(() => {
    const el = row.current;
    if (!el || !offered?.length) return;
    const measure = () => setMore({ before: el.scrollLeft > 4, after: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
    const sizes = new ResizeObserver(measure);
    sizes.observe(el);
    el.addEventListener("scroll", measure, { passive: true });
    return () => {
      sizes.disconnect();
      el.removeEventListener("scroll", measure);
    };
  }, [offered]);

  if (offered?.length === 0) return null;

  // To the first tile out of view on that side: an exact place, so that the snapping never pulls the row back.
  const turn = (way: 1 | -1) => {
    const el = row.current;
    const [first, second] = el?.children ?? [];
    if (!(first instanceof HTMLElement) || !(second instanceof HTMLElement)) return;
    const step = second.offsetLeft - first.offsetLeft;
    const inView = Math.max(1, Math.floor((el!.clientWidth + 9) / step));
    el!.scrollTo({ left: (Math.round(el!.scrollLeft / step) + way * inView) * step, behavior: "smooth" });
  };
  const arrow =
    "grid h-8 w-8 place-items-center rounded-full border border-line bg-paper transition hover:bg-sand active:scale-95 disabled:pointer-events-none disabled:opacity-35";

  return (
    <section aria-label="Предложения към поръчката" className={`@container ${className}`}>
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">{toFree > 0 ? "Избери още нещо до безплатната доставка" : "Добави още нещо към поръчката"}</h3>
        {(more.before || more.after) && (
          <div className="hidden shrink-0 gap-1.5 @sm:flex">
            <button type="button" disabled={!more.before} onClick={() => turn(-1)} className={arrow} aria-label="Предишни предложения">
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </button>
            <button type="button" disabled={!more.after} onClick={() => turn(1)} className={arrow} aria-label="Още предложения">
              <ChevronRight className="h-4 w-4" aria-hidden />
            </button>
          </div>
        )}
      </div>
      <ul
        ref={row}
        className="no-scrollbar -mx-5 mt-1.5 flex snap-x snap-mandatory scroll-px-5 gap-2 overflow-x-auto px-5 @sm:mx-0 @sm:scroll-px-0 @sm:px-0"
      >
        {offered === null
          ? [0, 1, 2].map((i) => <li key={i} className={`${TILE} animate-pulse bg-sand`} aria-hidden />)
          : offered.map((p) => {
              const inCart = items.some((i) => i.id === p.id);
              return (
                <li key={p.id} className={`${TILE} relative flex items-center gap-2.5 border border-line bg-paper p-1.5`}>
                  <Link
                    href={`/produkt/${p.slug}`}
                    onClick={onNavigate}
                    className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#efefed]"
                    tabIndex={-1}
                    aria-hidden
                  >
                    <ProductVisual product={p} size={64} className="h-full w-full" />
                  </Link>
                  <div className="flex h-full min-w-0 flex-1 flex-col justify-between">
                    <Link href={`/produkt/${p.slug}`} onClick={onNavigate} title={p.name} className="line-clamp-2 text-xs font-medium leading-[1.2] hover:text-forest">
                      {p.name}
                    </Link>
                    {/* The price keeps clear of the button, which sits in the corner. */}
                    <span className="pb-0.5 pr-9 text-sm font-bold leading-none tabular-nums text-tomato">{formatPrice(p.price)}</span>
                  </div>
                  <button
                    type="button"
                    disabled={inCart}
                    onClick={() => add(p)}
                    // Small to look at, but the area that takes a finger is larger.
                    className={`absolute bottom-1.5 right-1.5 grid h-7 w-7 place-items-center rounded-full transition after:absolute after:-inset-2 active:scale-95 ${inCart ? "bg-[#e4f6ea] text-[#14693a]" : "bg-ink text-white hover:brightness-125"}`}
                    aria-label={inCart ? `Добавено: ${p.name}` : `Добави в количката: ${p.name}, ${formatPrice(p.price)}`}
                  >
                    {inCart ? <Check className="h-4 w-4" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
                  </button>
                </li>
              );
            })}
      </ul>
    </section>
  );
}
