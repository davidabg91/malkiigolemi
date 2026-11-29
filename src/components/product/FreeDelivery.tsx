import { Truck } from "lucide-react";
import { FREE_DELIVERY_CARD, freeDeliveriesOf, freeDeliveryWithAll, type FreeDeliverySource } from "@/lib/free-delivery";

/**
 * The "Безплатна доставка" banner for a product that ships free with one or more couriers (Админ → Продукти):
 * a green strip along the bottom edge of the product's photo. Only the two words, as the shop wants it; with
 * whom, where to and that it needs a card payment is said on the product's page and at the checkout.
 * Draws nothing for any other product.
 */
export function FreeDeliveryBanner({ product, large = false, className = "" }: { product: FreeDeliverySource; large?: boolean; className?: string }) {
  if (freeDeliveriesOf(product).length === 0) return null;
  return (
    <span
      className={`flex items-center justify-center gap-1 whitespace-nowrap bg-[#15803d] text-center font-bold leading-[1.15] text-white ${
        large ? "gap-1.5 px-3 py-2 text-sm sm:text-base" : "px-1.5 py-1 text-[0.72rem] sm:text-xs"
      } ${className}`}
    >
      <Truck className={large ? "h-[1.15em] w-[1.15em] shrink-0" : "h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5"} strokeWidth={2.25} aria-hidden />
      Безплатна доставка
    </span>
  );
}

/** The promise as one small line, for where a product is a row and not a card: the cart, the search, the chat. */
export function FreeDeliveryPill({ product, className = "" }: { product: FreeDeliverySource; className?: string }) {
  const free = freeDeliveriesOf(product);
  if (free.length === 0) return null;
  return (
    <span className={`inline-flex max-w-full items-center gap-1 rounded-xl bg-[#e4f6ea] px-2 py-0.5 text-xs font-semibold leading-snug text-[#14693a] ${className}`}>
      <Truck className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="min-w-0">
        Безплатна доставка {freeDeliveryWithAll(free)} {FREE_DELIVERY_CARD}
      </span>
    </span>
  );
}
