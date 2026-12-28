import { Check, Truck } from "lucide-react";
import type { ReactNode } from "react";
import { formatPrice } from "@/lib/format";
import { FREE_DELIVERY_CARD, freeDeliveryWithAll, type FreeDelivery } from "@/lib/free-delivery";
import { FREE_SHIPPING_FROM } from "@/lib/site";

/**
 * How far the cart is from free delivery to an office or a locker (any courier, paid by card, from
 * FREE_SHIPPING_FROM up; see shippingFor in lib/site.ts): a bar and one line, in the cart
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
                <strong className="font-bold">Безплатна доставка</strong> до офис или автомат {FREE_DELIVERY_CARD}.
              </>
            ))
          ) : (
            <>
              Добави още <strong className="font-bold tabular-nums">{formatPrice(missing)}</strong> и доставката до офис или автомат е{" "}
              <strong className="font-bold">безплатна</strong> {FREE_DELIVERY_CARD}.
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

/**
 * The same in one line, for the cart drawer, where the products need the room. The places it covers (an office or
 * a locker) are spelled out on the cart page and at the checkout.
 */
export function FreeShippingLine({ subtotal, offers }: { subtotal: number; offers: FreeDelivery[] }) {
  const missing = FREE_SHIPPING_FROM - subtotal;
  const free = missing <= 0 || offers.length > 0;
  return (
    <div role="status" className={`text-[0.8125rem] leading-snug ${free ? "text-[#14693a]" : "text-ink"}`}>
      <p className="flex items-center gap-2">
        <Truck className="h-4 w-4 shrink-0" aria-hidden />
        <span className="min-w-0">
          {free ? (
            <>
              <strong className="font-bold">Безплатна доставка</strong> {missing > 0 && `${freeDeliveryWithAll(offers)} `}с карта в сайта
            </>
          ) : (
            <>
              Още <strong className="font-bold tabular-nums">{formatPrice(missing)}</strong> до безплатна доставка с карта в сайта
            </>
          )}
        </span>
        {free && <Check className="ml-auto h-4 w-4 shrink-0" aria-hidden />}
      </p>
      {!free && (
        <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-sand" aria-hidden>
          <span className="block h-full rounded-full bg-forest transition-[width] duration-500" style={{ width: `${Math.round((subtotal / FREE_SHIPPING_FROM) * 100)}%` }} />
        </span>
      )}
    </div>
  );
}
