"use client";

import { ArrowRight, Heart, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CartLine } from "@/components/layout/CartDrawer";
import { ProductGrid } from "@/components/product/ProductCard";
import { btn } from "@/components/ui";
import { CartSuggestions } from "@/components/checkout/CartSuggestions";
import { FreeShippingProgress } from "@/components/checkout/FreeShippingProgress";
import { formatPrice } from "@/lib/format";
import { FREE_DELIVERY_CARD, freeDeliveryWhere, freeDeliveryWith, freeOffers } from "@/lib/free-delivery";
import { liveCartData } from "@/actions/cart";
import { askLiveCards } from "@/lib/live-cards";
import { cartTotals, lineKey, useCart, useFreshCartPrices, useHydrated, useWishlist } from "@/lib/store";

function Empty({ icon: Icon, title, text }: { icon: typeof Heart; title: string; text: string }) {
  return (
    <div className="flex flex-col items-center rounded-tile bg-paper px-6 py-20 text-center shadow-soft">
      <span className="grid h-20 w-20 place-items-center rounded-full bg-lime">
        <Icon className="h-8 w-8" strokeWidth={1.5} aria-hidden />
      </span>
      <p className="mt-6 font-display text-xl font-semibold">{title}</p>
      <p className="mt-2 max-w-sm text-ink-soft">{text}</p>
      <Link href="/produkti" className={`${btn.primary} mt-7`}>
        Към продуктите
      </Link>
    </div>
  );
}

function Loading() {
  return <div className="h-80 animate-pulse rounded-tile bg-sand" aria-hidden />;
}

export function CartPage() {
  useFreshCartPrices(liveCartData);
  const hydrated = useHydrated();
  const items = useCart((s) => s.items);
  const clear = useCart((s) => s.clear);
  const { subtotal, savings, count } = cartTotals(items);
  const offers = freeOffers(items);

  if (!hydrated) return <Loading />;
  if (items.length === 0) {
    return <Empty icon={ShoppingBag} title="Количката е празна" text="Разгледай промоциите или добави любимите си продукти." />;
  }

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[1fr_24rem]">
      <div className="min-w-0 rounded-tile bg-paper px-5 py-2 shadow-soft sm:px-6">
        <ul className="divide-y divide-line">
          {items.map((i) => (
            <CartLine key={lineKey(i)} item={i} />
          ))}
        </ul>
        <div className="border-t border-line py-4 text-right">
          <button type="button" onClick={clear} className="text-sm font-medium text-ink-soft underline-offset-4 hover:text-tomato hover:underline">
            Изпразни количката
          </button>
        </div>
        <CartSuggestions className="border-t border-line pb-4 pt-4" />
      </div>

      <aside className="space-y-4 rounded-tile bg-paper p-6 shadow-soft lg:sticky lg:top-44" aria-label="Обобщение">
        <h2 className="font-display text-lg font-semibold">Обобщение</h2>
        <dl className="space-y-2 text-[0.95rem]">
          <div className="flex justify-between">
            <dt className="text-ink-soft">Продукти ({count})</dt>
            <dd className="font-medium tabular-nums">{formatPrice(subtotal)}</dd>
          </div>
          {savings > 0 && (
            <div className="flex justify-between text-forest">
              <dt>Спестяваш</dt>
              <dd className="font-medium tabular-nums">−{formatPrice(savings)}</dd>
            </div>
          )}
          <div className="flex justify-between gap-4">
            <dt className="text-ink-soft">Доставка</dt>
            {offers.length > 0 ? (
              // A product in the cart ships free: say with whom, and that any other choice is priced at the checkout.
              <dd className="text-right">
                {offers.map((o) => (
                  <span key={o.courier} className="block font-semibold text-[#14693a]">
                    Безплатна {freeDeliveryWith(o)} {freeDeliveryWhere(o)} {FREE_DELIVERY_CARD}
                  </span>
                ))}
                <span className="block text-sm text-ink-soft">с наложен платеж или друг куриер се изчислява на следващата стъпка</span>
              </dd>
            ) : (
              <dd className="text-ink-soft">изчислява се на следващата стъпка</dd>
            )}
          </div>
        </dl>
        {/* With a product that ships free, the line above already says so. */}
        {offers.length === 0 && <FreeShippingProgress subtotal={subtotal} />}
        <div className="flex items-baseline justify-between border-t border-line pt-4">
          <span className="font-semibold">Междинна сума</span>
          <span className="text-2xl font-bold tabular-nums">{formatPrice(subtotal)}</span>
        </div>
        <Link href="/porachka" className={`${btn.primary} w-full`}>
          Към поръчка
          <ArrowRight className="h-[18px] w-[18px]" />
        </Link>
      </aside>
    </div>
  );
}

/** The browser keeps whole cards: before they are shown the shop is asked which are still on sale and at what price. */
export function WishlistPage() {
  const hydrated = useHydrated();
  const items = useWishlist((s) => s.items);
  const refresh = useWishlist((s) => s.refresh);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    const ids = useWishlist.getState().items.map((p) => p.id);
    if (ids.length === 0) return;
    const stop = new AbortController();
    askLiveCards(ids, stop.signal)
      .then((fresh) => refresh(ids, fresh))
      // Without an answer the customer still gets the list as it was saved.
      .catch(() => {})
      .finally(() => {
        if (!stop.signal.aborted) setChecked(true);
      });
    return () => stop.abort();
  }, [refresh]);

  if (!hydrated) return <Loading />;
  if (items.length === 0) {
    return <Empty icon={Heart} title="Още нямаш любими" text="Натисни сърцето върху продукт, за да го запазиш тук за по-късно." />;
  }
  if (!checked) return <Loading />;
  return <ProductGrid products={items} />;
}
