"use client";

import { Heart, Minus, Plus } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import type { ProductCardData } from "@/lib/queries";
import { isSoldOut, leftOf } from "@/lib/on-hand";
import { choiceWord } from "@/lib/product-colors";
import { lineKey, useCart, useHydrated, useWishlist } from "@/lib/store";

export function QtyStepper({
  qty,
  onChange,
  size = "md",
  min = 0,
  max = null,
  label,
}: {
  qty: number;
  onChange: (qty: number) => void;
  size?: "sm" | "md";
  min?: number;
  /** No more than this many can be had; null = no limit. */
  max?: number | null;
  label: string;
}) {
  const h = size === "sm" ? "h-10" : "h-12";
  const w = size === "sm" ? "w-10" : "w-12";
  return (
    <div className={`inline-flex ${h} items-center rounded-full bg-forest text-white`} role="group" aria-label={`Количество: ${label}`}>
      <button
        type="button"
        onClick={() => onChange(Math.max(min, qty - 1))}
        className={`grid ${h} ${w} place-items-center rounded-full transition hover:bg-forest-deep`}
        aria-label="Намали количеството"
      >
        <Minus className="h-4 w-4" />
      </button>
      <span className="min-w-6 text-center text-sm font-semibold tabular-nums" aria-live="polite">
        {qty}
      </span>
      <button
        type="button"
        onClick={() => onChange(qty + 1)}
        disabled={max !== null && qty >= max}
        className={`grid ${h} ${w} place-items-center rounded-full transition hover:bg-forest-deep disabled:pointer-events-none disabled:opacity-35`}
        aria-label="Увеличи количеството"
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}

/** Round "+" on product cards that turns into a stepper once the product is in the cart. */
export function CardAddButton({ product }: { product: ProductCardData }) {
  const hydrated = useHydrated();
  const qty = useCart((s) => s.items.find((i) => i.id === product.id)?.qty ?? 0);
  const add = useCart((s) => s.add);
  const setQty = useCart((s) => s.setQty);

  if (isSoldOut(product)) return <span className="inline-flex min-h-11 items-center rounded-full bg-ink/10 px-4 text-sm font-semibold">Изчерпано</span>;

  // Sold in several colours: the colour is chosen on the product's page, so the same round "+" as on
  // every other card leads there instead of adding.
  if (product.colors && product.colors.length > 0) {
    return (
      <Link
        href={`/produkt/${product.slug}`}
        onClick={() => toast(`Избери ${choiceWord(product.colors)}`, { description: product.name, duration: 2500 })}
        className="grid h-11 w-11 place-items-center rounded-full bg-forest text-white transition duration-200 hover:scale-105 hover:bg-forest-deep active:scale-95"
        aria-label={`Избери ${choiceWord(product.colors)}: ${product.name}`}
      >
        <Plus className="h-5 w-5" aria-hidden />
      </Link>
    );
  }
  if (hydrated && qty > 0) {
    return <QtyStepper size="sm" qty={qty} onChange={(q) => setQty(lineKey(product), q)} max={leftOf(product)} label={product.name} />;
  }
  return (
    <button
      type="button"
      onClick={() => {
        add(product);
        toast.success("Добавено в количката", { description: product.name, duration: 2200 });
      }}
      className="grid h-11 w-11 place-items-center rounded-full bg-forest text-white transition duration-200 hover:scale-105 hover:bg-forest-deep active:scale-95"
      aria-label={`Добави в количката: ${product.name}`}
    >
      <Plus className="h-5 w-5" />
    </button>
  );
}

export function WishlistButton({ product, className = "" }: { product: ProductCardData; className?: string }) {
  const hydrated = useHydrated();
  const active = useWishlist((s) => s.items.some((i) => i.id === product.id));
  const toggle = useWishlist((s) => s.toggle);
  const on = hydrated && active;
  return (
    <button
      type="button"
      onClick={() => {
        toggle(product);
        toast(on ? "Премахнато от любими" : "Добавено в любими", { duration: 1800 });
      }}
      aria-pressed={on}
      aria-label={on ? `Премахни от любими: ${product.name}` : `Добави в любими: ${product.name}`}
      className={`grid h-10 w-10 place-items-center rounded-full bg-paper/95 text-ink shadow-soft transition hover:scale-110 ${className}`}
    >
      <Heart key={String(on)} className={`h-[18px] w-[18px] ${on ? "animate-pop fill-tomato text-tomato" : ""}`} />
    </button>
  );
}
