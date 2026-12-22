import { Truck } from "lucide-react";
import type { ReactNode } from "react";
import { formatPrice } from "@/lib/format";
import { FREE_DELIVERY_CARD, freeDeliveryWithAll, type FreeDelivery } from "@/lib/free-delivery";
import { FREE_SHIPPING_FROM } from "@/lib/site";

/**
 * How far the cart is from free delivery to an office or a locker (any courier, paid by card, from
 * FREE_SHIPPING_FROM up; see shippingFor in lib/site.ts): a bar and one line, in the cart, the cart drawer
 * and the checkout. `note` replaces the line once the sum is reached, where the payment decides it.
 * `offers` are the couriers a product in the cart already ships free with: then nothing more has to be added.
 */
export function FreeShippingProgress({ subtotal, offers = [], note, className = "" }: { subtotal: number; offers?: FreeDelivery[]; note?: ReactNode; className?: string }) {
  if (subtotal <= 0) return null;
  const missing = FREE_SHIPPING_FROM - subtotal;
  const reached = missing <= 0;
  if (!reached && offers.length > 0) {
    return (
      <p role="status" className={`flex items-start gap-2 rounded-2xl bg-[#e4f6ea] px-4 py-3 text-sm text-[#14693a] ${className}`}>
        <Truck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span>
          Доставката е <strong className="font-bold">безплатна</strong> {freeDeliveryWithAll(offers)} {FREE_DELIVERY_CARD}.
        </span>
      </p>
    );
  }
  const share = Math.min(100, Math.round((subtotal / FREE_SHIPPING_FROM) * 100));
  return (
    <div role="status" className={`rounded-2xl px-4 py-3 text-sm ${reached ? "bg-[#e4f6ea] text-[#14693a]" : "bg-sand text-ink"} ${className}`}>
      <p className="flex items-start gap-2">
        <Truck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span>
          {reached ? (
            (note ?? (
              <>
                <strong className="font-bold">Безплатна доставка</strong> до офис или автомат при плащане с карта.
              </>
            ))
          ) : (
            <>
              Добави още <strong className="font-bold tabular-nums">{formatPrice(missing)}</strong> и доставката до офис или автомат е{" "}
              <strong className="font-bold">безплатна</strong> при плащане с карта.
            </>
          )}
        </span>
      </p>
      <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-paper" aria-hidden>
        <span className={`block h-full rounded-full ${reached ? "bg-[#15803d]" : "bg-forest"}`} style={{ width: `${share}%` }} />
      </span>
    </div>
  );
}
