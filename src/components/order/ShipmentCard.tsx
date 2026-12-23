import { ArrowUpRight, CircleAlert, CircleCheck, MapPin, Tag, Truck, Undo2 } from "lucide-react";
import { CourierLogo } from "@/components/couriers/CourierLogos";
import { trackedWhen, TrackingTimeline } from "@/components/TrackingTimeline";
import type { Order } from "@/db/schema";
import { boxnowTrackingUrl } from "@/lib/boxnow";
import { courierName, isCourierId } from "@/lib/couriers";
import { econtTrackingUrl, parseEvents } from "@/lib/econt";
import { type ShipmentPhase, shipmentPhase } from "@/lib/shipment-phase";
import { site } from "@/lib/site";

const LOOK: Record<ShipmentPhase, { icon: typeof Truck; color: string; ground: string }> = {
  label: { icon: Tag, color: "#1f72c4", ground: "#e8f3ff" },
  moving: { icon: Truck, color: "#6d4fe0", ground: "#f0ebff" },
  courier: { icon: Truck, color: "#6d4fe0", ground: "#f0ebff" },
  waiting: { icon: MapPin, color: "#0c7d62", ground: "#e2f8f1" },
  delivered: { icon: CircleCheck, color: "#1c8436", ground: "#e7f8e2" },
  returned: { icon: Undo2, color: "#c8401a", ground: "#ffeee7" },
  problem: { icon: CircleAlert, color: "#c8401a", ground: "#ffeee7" },
};

/** The parcel for its customer: what the courier says of it now, its way so far, and the courier's own tracking. */
export function ShipmentCard({ order, className = "" }: { order: Pick<Order, "courier" | "trackingNumber" | "shipmentStatus" | "trackingEvents">; className?: string }) {
  if (!order.trackingNumber) return null;
  const phase = shipmentPhase(order.shipmentStatus);
  const { icon: Icon, color, ground } = LOOK[phase];
  const name = courierName(order.courier);
  const url = order.courier === "econt" ? econtTrackingUrl(order.trackingNumber) : order.courier === "boxnow" ? boxnowTrackingUrl(order.trackingNumber) : null;
  const status = order.shipmentStatus ?? "Товарителницата е готова";
  const hint =
    phase === "label"
      ? `Скоро предаваме пратката на ${name ?? "куриера"}.`
      : phase === "returned" || phase === "problem"
        ? `За въпроси: ${site.phone}.`
        : null;
  // The newest event is mostly what the words above say already: then only its time and place go under them.
  const events = parseEvents(order.trackingEvents).slice(-4);
  const last = events.at(-1);
  const repeated = last && last.text === order.shipmentStatus;
  const history = repeated ? events.slice(0, -1) : events;

  return (
    <div className={`rounded-3xl p-4 sm:p-5 ${className}`} style={{ background: ground }}>
      <div className="flex items-start gap-3.5">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-white" style={{ background: color }}>
          <Icon className="h-6 w-6" aria-hidden />
        </span>
        <div className="min-w-0 flex-1 self-center">
          <p className="text-[1.05rem] font-bold leading-snug">{status}</p>
          {repeated && <p className="mt-0.5 text-sm text-ink-soft">{[trackedWhen(last.time), last.place].filter(Boolean).join(" · ")}</p>}
          {hint && <p className="mt-0.5 text-sm text-ink-soft">{hint}</p>}
        </div>
      </div>
      {history.length > 0 && <TrackingTimeline events={history} color={color} />}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-2xl bg-paper p-3 pl-4">
        <div className="flex min-w-0 items-center gap-3">
          {isCourierId(order.courier) && <CourierLogo courier={order.courier} className={`w-auto shrink-0 ${order.courier === "econt" ? "h-4" : "h-7"}`} />}
          <p className="min-w-0 text-xs text-ink-soft">
            Товарителница
            <span className="block text-sm font-semibold tabular-nums text-ink">{order.trackingNumber}</span>
          </p>
        </div>
        {url && (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-11 items-center gap-1.5 rounded-full px-5 text-sm font-semibold text-white transition hover:brightness-90 max-sm:flex-1 max-sm:justify-center"
            style={{ background: color }}
          >
            Проследи
            <ArrowUpRight className="h-4 w-4" aria-hidden />
          </a>
        )}
      </div>
    </div>
  );
}
