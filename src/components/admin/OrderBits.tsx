import { Banknote, CalendarClock, CircleAlert, CircleCheck, CreditCard, MapPin, Package, StickyNote, Store, Tag, Truck, Undo2 } from "lucide-react";
import type { ComponentType, SVGProps } from "react";
import { CourierLogo } from "@/components/couriers/CourierLogos";
import { ProductVisual } from "@/components/product/PackShot";
import type { Order } from "@/db/schema";
import { type CourierId, isCourierId } from "@/lib/couriers";
import { parseEvents } from "@/lib/econt";
import { formatDate, formatPrice } from "@/lib/format";
import { lateBy, shipDayName, type ShipDue, shipDue, waitsForShipDay } from "@/lib/ship-day";
import { type ShipmentPhase, shipmentPhase, shipmentWords } from "@/lib/shipment-phase";
import { stripePaymentUrl } from "@/lib/stripe";

/**
 * What an admin has to see of an order at a glance, drawn the same way in the list and on the order's own page:
 * how it is paid (green = the money is here, orange = it is collected on delivery, red = not paid) and who carries it.
 */

type PaymentFields = Pick<Order, "payment" | "paidAt" | "refundedAt" | "delivery" | "status">;
export type PaymentKind = "paid" | "unpaid" | "refunded" | "cod" | "store";

export function paymentKind(o: PaymentFields): PaymentKind {
  if (o.refundedAt) return "refunded";
  if (o.payment === "card") return o.paidAt ? "paid" : "unpaid";
  return o.delivery === "store" ? "store" : "cod";
}

/** A delivery van over an open hand: the courier brings the parcel and takes the money. */
function VanOnHand(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 32 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M11.5 12.5H10V3h11v9.500M16.500 12.500H21M21 6h4.200L28.500 9.300v3.200H27" />
      <circle cx="14" cy="12.700" r="1.900" />
      <circle cx="24.300" cy="12.700" r="1.900" />
      <path d="M2 14.500h3.200l3.300 1.300h4.300a1.600 1.600 0 0 1 0 3.200H9.500M14.300 18.400l6-1.700a1.700 1.700 0 0 1 1.100 3.200L14 22.500 6.500 21H2" />
    </svg>
  );
}

const BADGES: Record<PaymentKind, { lines: [string] | [string, string]; icon: ComponentType<{ className?: string }>; tone: string; title: string }> = {
  paid: { lines: ["Платена"], icon: CreditCard, tone: "bg-[#0b7a12] text-white", title: "Платена с карта" },
  cod: { lines: ["Наложен", "платеж"], icon: VanOnHand, tone: "bg-[#c94f00] text-white", title: "Клиентът плаща на куриера при получаване" },
  store: { lines: ["Плаща в", "магазина"], icon: Store, tone: "bg-[#c94f00] text-white", title: "Клиентът плаща, когато вземе поръчката от магазина" },
  unpaid: { lines: ["Не е", "платена"], icon: CircleAlert, tone: "bg-tomato text-white", title: "Избрано е плащане с карта, но още не е платено" },
  refunded: { lines: ["Върнати", "пари"], icon: Undo2, tone: "bg-ink-soft text-white", title: "Плащането с карта е върнато на клиента" },
};

/** The coloured sign for how an order is paid. `large` is for the head of the order's page. */
export function PaymentBadge({ order, large = false }: { order: PaymentFields; large?: boolean }) {
  const kind = paymentKind(order);
  const { lines, icon: Icon, tone, title } = BADGES[kind];
  // Nothing is collected for a cancelled order; one that is paid still has money to give back, so it stays green.
  const colours = order.status === "cancelled" && kind !== "paid" ? "bg-sand text-ink-soft" : tone;
  return (
    <span
      title={title}
      className={`inline-flex shrink-0 items-center whitespace-nowrap font-bold leading-[1.15] ${colours} ${large ? "min-h-11 gap-2 rounded-2xl px-3.5 py-1.5 text-[0.95rem] sm:text-base" : "min-h-8 gap-1.5 rounded-xl px-2.5 py-1 text-xs"}`}
    >
      <Icon className={`w-auto shrink-0 ${large ? "h-6" : "h-[1.125rem]"}`} aria-hidden />
      <span>
        {lines[0]}
        {lines[1] && (
          <>
            {" "}
            <br />
            {lines[1]}
          </>
        )}
      </span>
    </span>
  );
}

/** Beside "Платена": what is still to be settled of an order paid by card, collected from the customer or given back. */
export function DueOnDelivery({ order }: { order: Pick<Order, "dueOnDelivery" | "refundDue" | "status"> }) {
  if (order.status === "cancelled" || (order.dueOnDelivery <= 0 && order.refundDue <= 0)) return null;
  return (
    <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#ffe3bd] px-2 py-0.5 text-xs font-bold text-[#6e2c00]">
      {order.refundDue > 0 ? `За връщане ${formatPrice(order.refundDue)}` : `Доплаща ${formatPrice(order.dueOnDelivery)}`}
    </span>
  );
}

const SHIP_TONE: Record<ShipDue, string> = { late: "bg-tomato text-white", today: "bg-[#ffd9a6] text-[#5a2c00]", later: "bg-[#cde5f6] text-[#0c3350]" };

/** The day an order that is not sent yet is to be sent on: red when it has passed, orange on the day itself. */
export function ShipDayTag({ order, today }: { order: Pick<Order, "shipOn" | "status" | "readyAt" | "delivery">; today: string }) {
  if (!order.shipOn || !waitsForShipDay(order)) return null;
  const due = shipDue(order.shipOn, today);
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-bold leading-tight ${SHIP_TONE[due]}`}>
      <CalendarClock className="h-4 w-4 shrink-0" aria-hidden />
      <span>
        {order.delivery === "store" ? "Да е готова" : "Да се изпрати"} {shipDayName(order.shipOn, today)}
        {due === "late" && `, закъснява ${lateBy(order.shipOn, today)}`}
      </span>
    </span>
  );
}

/** The shop's own note, on the yellow of a paper one. Never for the customer. */
export function AdminNoteLine({ note, className = "" }: { note: string | null; className?: string }) {
  if (!note) return null;
  return (
    <p className={`flex items-start gap-1.5 rounded-lg bg-[#fff3b8] px-2 py-1.5 text-sm leading-snug text-[#443500] ${className}`} title={note}>
      <StickyNote className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span className="line-clamp-3 min-w-0 whitespace-pre-line break-words">{note}</span>
    </p>
  );
}

const LINE = "inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold";

/** The last row under an order's sums: how it is paid in words, when, and the way to the payment in Stripe. */
export function PaymentLine({ order }: { order: PaymentFields & Pick<Order, "stripePaymentIntent"> }) {
  const kind = paymentKind(order);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {kind === "paid" ? (
        <span className={`${LINE} bg-[#d3f5cf] text-[#0b3d10] ring-1 ring-inset ring-[#0b7a12]/45`}>
          <CircleCheck className="h-5 w-5 shrink-0 fill-[#0b7a12] text-white" aria-hidden />
          Платена {formatDate(order.paidAt!)}
        </span>
      ) : kind === "refunded" ? (
        <span className={`${LINE} bg-sand`}>
          <Undo2 className="h-5 w-5 shrink-0" aria-hidden />
          Парите са върнати {formatDate(order.refundedAt!)}
        </span>
      ) : kind === "unpaid" ? (
        <span className={`${LINE} bg-tomato/10 text-tomato ring-1 ring-inset ring-tomato/40`}>
          <CircleAlert className="h-5 w-5 shrink-0" aria-hidden />
          Плащане с карта: не е платено
        </span>
      ) : (
        <span className={`${LINE} bg-[#ffe3bd] text-[#6e2c00] max-sm:gap-1.5 max-sm:px-2.5 max-sm:text-[0.78rem] max-sm:tracking-[-0.015em]`}>
          <Banknote className="h-5 w-5 shrink-0" aria-hidden />
          {kind === "store" ? "Плащане в магазина при взимане" : "Плащане при получаване (наложен платеж)"}
        </span>
      )}
      {order.stripePaymentIntent && (
        <a href={stripePaymentUrl(order.stripePaymentIntent)} target="_blank" rel="noopener noreferrer" className="py-1 text-sm font-medium underline underline-offset-2">
          в Stripe
        </a>
      )}
    </div>
  );
}

/** On an order that came from the Facebook group, wherever it stands among the others. */
export function FacebookTag() {
  return <span className="ml-1.5 rounded bg-[#e2ecfb] px-1.5 py-0.5 text-[0.65rem] font-bold text-[#1b3f7a]">Facebook</span>;
}

/** The logos are of very different shapes: these heights make them look equally big. */
const LOGO_SIZE: Record<CourierId, { large: string; small: string }> = {
  econt: { large: "h-[1.15rem] sm:h-6", small: "h-3.5" },
  speedy: { large: "h-6 sm:h-8", small: "h-5" },
  boxnow: { large: "h-9 sm:h-11", small: "h-7" },
  pigeon: { large: "h-7 sm:h-9", small: "h-[1.375rem]" },
};

export function CourierMark({ courier, large = false }: { courier: CourierId; large?: boolean }) {
  return <CourierLogo courier={courier} className={`w-auto shrink-0 ${LOGO_SIZE[courier][large ? "large" : "small"]}`} />;
}

/** Who carries the order: the courier's logo, or the shop when the customer comes for it. */
export function OrderCarrier({ order, large = false }: { order: Pick<Order, "delivery" | "courier">; large?: boolean }) {
  if (order.delivery !== "store" && isCourierId(order.courier)) return <CourierMark courier={order.courier} large={large} />;
  const Icon = order.delivery === "store" ? Store : Truck;
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap font-bold text-forest ${large ? "text-base sm:text-lg" : "text-sm"}`}>
      <Icon className={large ? "h-6 w-6" : "h-[1.125rem] w-[1.125rem]"} aria-hidden />
      {order.delivery === "store" ? "От магазина" : "Без куриер"}
    </span>
  );
}

const SHIPMENT: Record<ShipmentPhase, { icon: ComponentType<{ className?: string }>; tone: string }> = {
  label: { icon: Tag, tone: "bg-[#2b7fc4]" },
  moving: { icon: Truck, tone: "bg-[#6d4fd1]" },
  courier: { icon: Truck, tone: "bg-[#6d4fd1]" },
  waiting: { icon: MapPin, tone: "bg-[#c77700]" },
  delivered: { icon: CircleCheck, tone: "bg-[#0b7a12]" },
  returned: { icon: Undo2, tone: "bg-tomato" },
  problem: { icon: CircleAlert, tone: "bg-tomato" },
};
const eventTime = new Intl.DateTimeFormat("bg-BG", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Sofia" });

/**
 * What the courier says about the parcel, under the order's own status: first that its waybill is made, then where it
 * is. A confirmed order for a courier the site makes waybills with says that it has none yet.
 */
export function ShipmentSign({ order: o }: { order: Pick<Order, "status" | "delivery" | "courier" | "trackingNumber" | "shipmentStatus" | "trackingEvents"> }) {
  if (o.delivery === "store" && !o.trackingNumber) return null;
  if (!o.trackingNumber)
    return o.status === "confirmed" && (o.courier === "econt" || o.courier === "boxnow") ? (
      <p className="mt-1.5 inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-dashed border-ink/30 px-2 py-1 text-xs font-semibold text-ink-soft">
        <Tag className="h-3.5 w-3.5 shrink-0" aria-hidden />
        Няма товарителница
      </p>
    ) : null;
  const phase = shipmentPhase(o.shipmentStatus);
  // Nothing new: the order's own status already says it.
  if (phase === "delivered" && o.status === "delivered") return null;
  const { icon: Icon, tone } = SHIPMENT[phase];
  const last = parseEvents(o.trackingEvents).at(-1);
  const made = phase === "label";
  return (
    <p className="mt-1.5 flex w-fit max-w-[15rem] items-start gap-2 rounded-xl bg-paper py-1 pl-1 pr-2.5 text-left shadow-soft" title={`Товарителница ${o.trackingNumber}`}>
      <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg text-white ${tone}`}>
        <Icon className="h-4 w-4" aria-hidden />
      </span>
      <span className="min-w-0 self-center">
        <span className={`block text-xs font-bold leading-tight ${phase === "returned" || phase === "problem" ? "text-tomato" : ""}`}>{made ? "Извадена товарителница" : shipmentWords(o.shipmentStatus)}</span>
        {(made || last) && (
          <span className="mt-0.5 block text-[0.7rem] leading-tight text-ink-soft">{made ? "Още не е предадена на куриера" : [eventTime.format(new Date(last!.time)), last!.place].filter(Boolean).join(" · ")}</span>
        )}
      </span>
    </p>
  );
}

export type ThumbProduct = { image: string | null; pack: string; color: string; brand: string | null; name: string };

/** A product's small picture in an order; a box when the line has no product from the site. */
export function OrderThumb({ product, className }: { product: ThumbProduct | undefined; className: string }) {
  return (
    <span
      className={`grid shrink-0 place-items-center overflow-hidden ${className}`}
      style={{ background: product ? `color-mix(in srgb, ${product.color} 12%, #f1e4dc)` : "#f1ede2" }}
    >
      {product ? <ProductVisual product={product} size={112} className="h-[88%] w-[88%]" /> : <Package className="h-[45%] w-[45%] text-ink-soft" aria-hidden />}
    </span>
  );
}
