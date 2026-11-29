import { Truck } from "lucide-react";
import { FREE_DELIVERY_CARD, freeDeliveryOf, freeDeliveryWith, type FreeDeliverySource } from "@/lib/free-delivery";

/**
 * The "Безплатна доставка" banner for a product that ships free with a courier (Админ → Продукти): a green
 * strip along the bottom edge of the product's photo, saying with whom. On a narrow card the courier's name
 * goes on a second line instead of being cut off. Draws nothing for any other product.
 */
export function FreeDeliveryBanner({ product, large = false, className = "" }: { product: FreeDeliverySource; large?: boolean; className?: string }) {
  const free = freeDeliveryOf(product);
  if (!free) return null;
  return (
    <span
      className={`flex flex-wrap items-center justify-center gap-x-1 bg-[#15803d] text-center font-bold leading-[1.15] text-white ${
        // Two short lines on a phone's card take as little of the photo as they can and still read easily.
        large ? "gap-x-1.5 px-3 py-2 text-sm sm:text-base" : "px-1.5 py-[3px] text-[0.69rem] sm:py-1 sm:text-xs"
      } ${className}`}
    >
      <span className="inline-flex items-center gap-1 whitespace-nowrap">
        <Truck className={large ? "h-[1.15em] w-[1.15em] shrink-0" : "h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5"} strokeWidth={2.25} aria-hidden />
        Безплатна доставка
      </span>
      {/* Free only when paid by card: the condition stays on the banner itself, short on a card, in full on the product page. */}
      <span className="whitespace-nowrap">
        {freeDeliveryWith(free)}
        {large ? ` ${FREE_DELIVERY_CARD}` : ", с карта"}
      </span>
    </span>
  );
}

/** The same promise as one small line, for where a product is a row and not a card: the cart, the search, the chat. */
export function FreeDeliveryPill({ product, className = "" }: { product: FreeDeliverySource; className?: string }) {
  const free = freeDeliveryOf(product);
  if (!free) return null;
  return (
    <span className={`inline-flex max-w-full items-center gap-1 rounded-xl bg-[#e4f6ea] px-2 py-0.5 text-xs font-semibold leading-snug text-[#14693a] ${className}`}>
      <Truck className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="min-w-0">
        Безплатна доставка {freeDeliveryWith(free)} {FREE_DELIVERY_CARD}
      </span>
    </span>
  );
}
