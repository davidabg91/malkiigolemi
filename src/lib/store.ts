"use client";

import { useEffect, useSyncExternalStore } from "react";
import { track } from "./track";
import { adContentId } from "./consent";
import { pixelEvent } from "./pixel";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { unitPriceFor } from "./format";
import { leftOf } from "./on-hand";
import { ownColorPrice } from "./product-colors";
import type { ProductCardData } from "./queries";

/** `chosenColor` is set for a product sold in several colours: each colour is its own line in the cart. */
export type CartItem = ProductCardData & { qty: number; chosenColor?: string | null };

/** What tells cart lines apart: the product and, when it has colours, the one chosen. */
export const lineKey = (i: { id: number; chosenColor?: string | null }) => `${i.id}|${i.chosenColor ?? ""}`;

type CartState = {
  items: CartItem[];
  open: boolean;
  setOpen: (open: boolean) => void;
  /** Says how many were added: fewer than asked for (even 0) when there are not so many left. */
  add: (p: ProductCardData, qty?: number, color?: string | null) => number;
  /** `key` is the line's `lineKey`. */
  setQty: (key: string, qty: number) => void;
  remove: (key: string) => void;
  clear: () => void;
  /** Takes out what ran out and leaves of the rest as much as there is. */
  fit: () => void;
  /** Replaces the remembered price and delivery time of items with fresh data; quantities stay. */
  refresh: (fresh: ProductCardData[]) => void;
};

const MAX_QTY = 99;

/** The most a line may hold: what the site has left of it, as far as this browser knows. The order asks the shop itself. */
const most = (p: ProductCardData, color: string | null | undefined) => Math.min(MAX_QTY, leftOf(p, color) ?? MAX_QTY);

export const useCart = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      open: false,
      setOpen: (open) => set({ open }),
      add: (p, qty = 1, color = null) => {
        const key = lineKey({ id: p.id, chosenColor: color });
        const had = get().items.find((i) => lineKey(i) === key)?.qty ?? 0;
        const now = Math.max(had, Math.min(most(p, color), had + qty));
        const added = now - had;
        if (added === 0) {
          // The line still learns what is left, so the cart can say so.
          set((s) => ({ items: s.items.map((i) => (lineKey(i) === key ? { ...i, ...p } : i)) }));
          return 0;
        }
        track({ t: "cart_add", id: p.id });
        const unit = ownColorPrice(p, color)?.price ?? p.price;
        pixelEvent("AddToCart", { content_ids: [adContentId(p)], content_type: "product", content_name: p.name, value: (unit * added) / 100, currency: "EUR" });
        set((s) => ({
          items: had > 0 ? s.items.map((i) => (lineKey(i) === key ? { ...i, ...p, qty: now } : i)) : [...s.items, { ...p, chosenColor: color, qty: now }],
        }));
        return added;
      },
      setQty: (key, qty) =>
        set((s) => ({
          items:
            qty <= 0
              ? s.items.filter((i) => lineKey(i) !== key)
              : // Never up past what is left; down is always possible.
                s.items.map((i) => (lineKey(i) === key ? { ...i, qty: Math.min(qty, Math.max(i.qty, most(i, i.chosenColor))) } : i)),
        })),
      remove: (key) => set((s) => ({ items: s.items.filter((i) => lineKey(i) !== key) })),
      clear: () => set({ items: [] }),
      fit: () =>
        set((s) => ({
          items: s.items.flatMap((i) => {
            const qty = Math.min(i.qty, most(i, i.chosenColor));
            return qty > 0 ? [{ ...i, qty }] : [];
          }),
        })),
      refresh: (fresh) =>
        set((s) => ({
          items: s.items.map((i) => {
            const f = fresh.find((p) => p.id === i.id);
            return f ? { ...i, ...f, qty: i.qty } : i;
          }),
        })),
    }),
    { name: "limona-cart", partialize: (s) => ({ items: s.items }) },
  ),
);

/** How many of each product the cart holds, all its colours together. */
export function productQty(items: CartItem[]) {
  const qty = new Map<number, number>();
  for (const i of items) qty.set(i.id, (qty.get(i.id) ?? 0) + i.qty);
  return qty;
}

export function cartTotals(items: CartItem[]) {
  let subtotal = 0;
  let count = 0;
  let savings = 0;
  // The price for quantity counts every colour of a product together, as the order does.
  const perProduct = productQty(items);
  for (const i of items) {
    const unit = unitPriceFor(i, perProduct.get(i.id)!, i.chosenColor);
    // What it costs without any discount: for a colour with its own price, that colour's regular price.
    const own = ownColorPrice(i, i.chosenColor);
    const full = own ? (own.oldPrice ?? own.price) : i.oldPrice && i.oldPrice > i.price ? i.oldPrice : i.price;
    subtotal += unit * i.qty;
    count += i.qty;
    savings += (full - unit) * i.qty;
  }
  return { subtotal, count, savings };
}

/** Whole cards kept in the browser. */
type Remembered = {
  items: ProductCardData[];
  /** Takes the fresh cards of the products in `asked` and forgets those that came back without one. */
  refresh: (asked: number[], fresh: ProductCardData[]) => void;
};

type WishlistState = Remembered & { toggle: (p: ProductCardData) => void };

type RecentState = Remembered & { push: (p: ProductCardData) => void };

const onlyLive = (items: ProductCardData[], asked: number[], fresh: ProductCardData[]) =>
  items.flatMap((i) => (asked.includes(i.id) ? (fresh.find((p) => p.id === i.id) ?? []) : i));

export const useWishlist = create<WishlistState>()(
  persist(
    (set) => ({
      items: [],
      toggle: (p) =>
        set((s) => ({
          items: s.items.some((i) => i.id === p.id)
            ? s.items.filter((i) => i.id !== p.id)
            : [p, ...s.items],
        })),
      refresh: (asked, fresh) => set((s) => ({ items: onlyLive(s.items, asked, fresh) })),
    }),
    { name: "limona-wishlist" },
  ),
);

export const useRecent = create<RecentState>()(
  persist(
    (set) => ({
      items: [],
      push: (p) => set((s) => ({ items: [p, ...s.items.filter((i) => i.id !== p.id)].slice(0, 10) })),
      refresh: (asked, fresh) => set((s) => ({ items: onlyLive(s.items, asked, fresh) })),
    }),
    { name: "limona-recent" },
  ),
);

// A tab that was opened before an order still holds the old cart in memory, and its next change would
// write that old cart back. Re-read the saved copy whenever another tab changes it.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === "limona-cart") void useCart.persist.rehydrate();
    if (e.key === "limona-wishlist") void useWishlist.persist.rehydrate();
  });
}

/** A line that asks for more than there is, as far as the cart knows. */
export const isShort = (i: CartItem) => {
  const left = leftOf(i, i.chosenColor);
  return left !== null && i.qty > left;
};

/** Asks the shop about everything in the cart again: prices, delivery times and what is left. */
export async function refreshCart(load: (ids: number[]) => Promise<ProductCardData[]>) {
  const ids = useCart.getState().items.map((i) => i.id);
  if (ids.length > 0) useCart.getState().refresh(await load(ids));
}

/**
 * Brings cart prices up to date once per page: a promotion may have started or ended since the items
 * were added. The order itself is always priced on the server; this only keeps the totals honest.
 */
export function useFreshCartPrices(load: (ids: number[]) => Promise<ProductCardData[]>) {
  const hydrated = useHydrated();
  useEffect(() => {
    if (!hydrated) return;
    const ids = useCart.getState().items.map((i) => i.id);
    if (ids.length === 0) return;
    let live = true;
    load(ids)
      .then((fresh) => {
        if (live) useCart.getState().refresh(fresh);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [hydrated, load]);
}

const noop = () => () => {};

/** False on the server and during hydration, true afterwards — guards localStorage-backed UI. */
export function useHydrated() {
  return useSyncExternalStore(noop, () => true, () => false);
}
