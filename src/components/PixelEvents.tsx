"use client";

import { useEffect } from "react";
import { adContentId, purchaseEventId } from "@/lib/consent";
import { pixelEvent } from "@/lib/pixel";
import { useCart, useHydrated } from "@/lib/store";

/** The product page: tells the pixel which product was looked at, for ads that show it again. */
export function PixelViewContent({ id, sku, name, price }: { id: number; sku: string; name: string; price: number }) {
  useEffect(() => {
    pixelEvent("ViewContent", { content_ids: [adContentId({ id, sku })], content_type: "product", content_name: name, value: price / 100, currency: "EUR" });
  }, [id, sku, name, price]);
  return null;
}

/** The checkout page, once per visit to it. */
export function PixelInitiateCheckout() {
  const hydrated = useHydrated();
  useEffect(() => {
    if (!hydrated) return;
    const items = useCart.getState().items;
    if (!items.length) return;
    pixelEvent("InitiateCheckout", {
      content_ids: [...new Set(items.map(adContentId))],
      content_type: "product",
      num_items: items.reduce((n, i) => n + i.qty, 0),
      value: items.reduce((s, i) => s + i.price * i.qty, 0) / 100,
      currency: "EUR",
    });
  }, [hydrated]);
  return null;
}

/** Set by the checkout just before it leaves for the order page or Stripe: this browser placed the order. */
export const PLACED_KEY = "mg-placed-order";

/**
 * The order page of an order this browser has just placed (and, for a card, paid): the purchase, once.
 * The server sends the same purchase with the same id (lib/meta-capi.ts), and Meta counts it once.
 */
export function PixelPurchase({ number, value, items }: { number: string; value: number; items: { sku: string; productId: number | null; qty: number; price: number }[] }) {
  useEffect(() => {
    try {
      if (localStorage.getItem(PLACED_KEY) !== number) return;
      localStorage.removeItem(PLACED_KEY);
    } catch {
      return;
    }
    pixelEvent(
      "Purchase",
      {
        content_ids: [...new Set(items.map(adContentId))],
        contents: items.map((i) => ({ id: adContentId(i), quantity: i.qty, item_price: i.price / 100 })),
        content_type: "product",
        num_items: items.reduce((n, i) => n + i.qty, 0),
        value: value / 100,
        currency: "EUR",
      },
      purchaseEventId(number),
    );
  }, [number, value, items]);
  return null;
}
