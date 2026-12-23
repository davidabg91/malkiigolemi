import { deliveryState, type DeliveryKind } from "@/lib/availability";
import type { Counted } from "@/lib/on-hand";

/** A lorry at speed, as on the signs of couriers. Filled, so it still reads when it is drawn very small. */
export function FastTruck({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 24" className={className} aria-hidden focusable="false">
      <path d="M1 8.2h8M3.5 12.4h5.5M0.9 16.6h5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path
        fill="currentColor"
        d="M11 5.2q0-1.7 1.7-1.7h9.8q1.5 0 1.5 1.5v2.2h4.3q1.1 0 1.8.9l3.3 4.3q.6.8.6 1.8v3.5q0 1.6-1.6 1.6h-.4a3.7 3.7 0 0 0-7.2 0h-4.4a3.7 3.7 0 0 0-7.2 0h-.6q-1.6 0-1.6-1.6zm15 4.2v3.6h5l-2.5-3.2q-.3-.4-.8-.4z"
      />
      <circle cx="16.8" cy="20" r="2.3" fill="currentColor" />
      <circle cx="28.4" cy="20" r="2.3" fill="currentColor" />
    </svg>
  );
}

const STYLES: Record<Exclude<DeliveryKind, "soldout">, { box: string; icon: string }> = {
  available: { box: "bg-[#e6f5e9] text-[#14532d]", icon: "text-[#15803d]" },
  delivery: { box: "bg-[#fdf0d8] text-[#4a2813]", icon: "text-tomato" },
  expected: { box: "bg-[#e5eeff] text-[#1c3f94]", icon: "text-[#2f62d9]" },
};

/**
 * When the product reaches the customer, in the bottom-left corner of its card: "Доставка 5–7 работни дни" on cream,
 * goods on their way on blue, goods sent at once on green. The text wraps and the box grows with it: the admin types
 * the time by hand and it must not be cut off. A product that ran out says „Изчерпано“ there, in larger letters.
 */
export function CardDelivery({ product }: { product: { availability?: string | null; deliveryTime?: string | null } & Counted }) {
  const { kind, label } = deliveryState(product);
  if (kind === "soldout") return <p className="card-delivery card-soldout">{label}</p>;
  const style = STYLES[kind];
  return (
    <p className={`card-delivery ${style.box}`}>
      <FastTruck className={`card-delivery-icon ${style.icon}`} />
      {/* A word joiner after the dash keeps a range such as "5–7" on one line. */}
      <span className="min-w-0 text-balance [overflow-wrap:anywhere]">{label.replace(/([–—-])(?=\d)/g, "$1\u2060")}</span>
    </p>
  );
}
