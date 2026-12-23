"use client";

import { Minus, Plus } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { formatPrice } from "@/lib/format";
import { isSoldOut, leftOf } from "@/lib/on-hand";
import { choiceWord, priceRange } from "@/lib/product-colors";
import type { ProductCardData } from "@/lib/queries";
import { lineKey, useCart, useHydrated } from "@/lib/store";

/**
 * The bottom row of a product card: when it arrives (`delivery`) and the red price, which is the button that puts the
 * product in the cart. Once it is there, the place of the delivery time is taken by − 1 +, with the "+" where it was.
 * A product that ran out says so in that place, and its price is only a price.
 * Every size follows the card's width (`.card-foot` in globals.css).
 */
export function CardFoot({ product, delivery }: { product: ProductCardData; delivery: ReactNode }) {
  const hydrated = useHydrated();
  const qty = useCart((s) => s.items.find((i) => i.id === product.id)?.qty ?? 0);
  const add = useCart((s) => s.add);
  const setQty = useCart((s) => s.setQty);

  // Colours (or sizes) that cost differently: the lowest price, as on the product's page.
  const range = priceRange(product);
  const price = formatPrice(range.min);
  const from = range.min < range.max;
  const label = (
    <span className="whitespace-nowrap">
      {from && <span className="card-price-from">от </span>}
      {/* A thin space before the sign: the row is narrow. */}
      {price.replace(/\s(?=€)/, "\u202f")}
    </span>
  );
  const plus = (
    <span className="card-plus" aria-hidden>
      <Plus strokeWidth={2.6} />
    </span>
  );

  if (isSoldOut(product)) {
    return (
      <div className="card-foot">
        <div className="card-foot-row">
          {delivery}
          <p className="card-price card-price-out">{label}</p>
        </div>
      </div>
    );
  }

  // Sold in several colours: the colour is chosen on the product's page, so the button leads there.
  if (product.colors && product.colors.length > 0) {
    const word = choiceWord(product.colors);
    return (
      <div className="card-foot">
        <div className="card-foot-row">
          {delivery}
          <Link
            href={`/produkt/${product.slug}`}
            onClick={() => toast(`Избери ${word}`, { description: product.name, duration: 2500 })}
            className="card-price card-price-button"
            aria-label={`${from ? "От " : ""}${price}. Избери ${word}: ${product.name}`}
          >
            {label}
            {plus}
          </Link>
        </div>
      </div>
    );
  }

  if (hydrated && qty > 0) {
    const key = lineKey(product);
    const left = leftOf(product);
    return (
      <div className="card-foot">
        <div className="card-foot-row">
          <p className="card-price">{label}</p>
          <div className="card-stepper" role="group" aria-label={`Количество: ${product.name}`}>
            <button type="button" onClick={() => setQty(key, qty - 1)} aria-label="Намали количеството">
              <Minus strokeWidth={2.6} aria-hidden />
            </button>
            <span aria-live="polite">{qty}</span>
            <button type="button" onClick={() => setQty(key, qty + 1)} disabled={left !== null && qty >= left} aria-label="Увеличи количеството">
              <Plus strokeWidth={2.6} aria-hidden />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="card-foot">
      <div className="card-foot-row">
        {delivery}
        <button
          type="button"
          onClick={() => {
            add(product);
            toast.success("Добавено в количката", { description: product.name, duration: 2200 });
          }}
          className="card-price card-price-button"
          aria-label={`${price}. Добави в количката: ${product.name}`}
        >
          {label}
          {plus}
        </button>
      </div>
    </div>
  );
}
