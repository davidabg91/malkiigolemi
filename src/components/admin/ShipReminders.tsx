import { and, asc, gt, inArray, isNull } from "drizzle-orm";
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { db } from "@/db";
import { orderItems, orders } from "@/db/schema";
import { formatPrice } from "@/lib/format";
import { lineName } from "@/lib/product-colors";
import { sofiaDay } from "@/lib/season";
import { lateBy, shipDayName, shipDue } from "@/lib/ship-day";
import { AdminNoteLine, FacebookTag, OrderCarrier, PaymentBadge } from "./OrderBits";

/**
 * The orders that wait for the day agreed with the customer, from the site and from Facebook alike: the late ones and
 * today's in sight, the coming ones folded under them. One that is sent, cancelled or put ready does not remind.
 */
export async function ShipReminders() {
  const today = sofiaDay();
  const waiting = await db
    .select({
      id: orders.id,
      number: orders.number,
      name: orders.name,
      source: orders.source,
      status: orders.status,
      delivery: orders.delivery,
      courier: orders.courier,
      city: orders.city,
      payment: orders.payment,
      paidAt: orders.paidAt,
      refundedAt: orders.refundedAt,
      total: orders.total,
      adminNote: orders.adminNote,
      shipOn: orders.shipOn,
    })
    .from(orders)
    // „Greater than nothing“ and not „is not null“: that way only the few orders with a day are read, by the index.
    .where(and(gt(orders.shipOn, ""), inArray(orders.status, ["new", "confirmed"]), isNull(orders.readyAt)))
    .orderBy(asc(orders.shipOn), asc(orders.id))
    .limit(100);
  if (!waiting.length) return null;

  const lines = await db
    .select({ orderId: orderItems.orderId, name: orderItems.name, color: orderItems.color, qty: orderItems.qty })
    .from(orderItems)
    .where(inArray(orderItems.orderId, waiting.map((o) => o.id)))
    .orderBy(asc(orderItems.id));
  const goodsOf = new Map<number, string>();
  for (const l of lines) goodsOf.set(l.orderId, [goodsOf.get(l.orderId), `${lineName(l.name, l.color)} × ${l.qty}`].filter(Boolean).join(", "));

  const now = waiting.filter((o) => shipDue(o.shipOn!, today) !== "later");
  const later = waiting.filter((o) => shipDue(o.shipOn!, today) === "later");
  const late = now.filter((o) => o.shipOn! < today).length;

  const row = (o: (typeof waiting)[number]) => {
    const due = shipDue(o.shipOn!, today);
    return (
      <li key={o.id} className="relative flex gap-3 px-4 py-3 transition hover:bg-sand/60">
        <span className={`w-1.5 shrink-0 rounded-full ${due === "late" ? "bg-tomato" : due === "today" ? "bg-[#e8850c]" : "bg-[#5b9fd0]"}`} aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className={`text-sm font-bold ${due === "late" ? "text-tomato" : due === "today" ? "text-[#8a4300]" : "text-[#0c3350]"}`}>
                <span className="inline-block first-letter:uppercase">{shipDayName(o.shipOn!, today)}</span>
                {due === "late" && ` · закъснява ${lateBy(o.shipOn!, today)}`}
              </p>
              <p className="break-words text-[1.05rem] font-bold leading-snug">
                {/* The whole row opens the order. */}
                <Link href={`/admin/porachki/${o.id}`} className="after:absolute after:inset-0">
                  {o.name.trim() || o.number}
                </Link>
              </p>
            </div>
            <PaymentBadge order={o} />
          </div>
          <p className="mt-0.5 flex min-h-6 flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-soft">
            <OrderCarrier order={o} />
            <span>
              {[o.delivery !== "store" && o.city, o.number].filter(Boolean).join(" · ")}
              {o.source === "facebook" && <FacebookTag />}
            </span>
            <span className="font-bold text-ink">{formatPrice(o.total)}</span>
          </p>
          <p className="mt-0.5 line-clamp-2 text-sm">{goodsOf.get(o.id)}</p>
          <AdminNoteLine note={o.adminNote} className="mt-1.5" />
        </div>
      </li>
    );
  };

  return (
    <section aria-label="Поръчки за определена дата" className="mb-4 overflow-hidden rounded-card bg-paper shadow-soft">
      {now.length > 0 && (
        <>
          <h2 className={`px-4 py-3 text-lg font-bold leading-snug ${late > 0 ? "bg-tomato text-white" : "bg-[#ffd9a6] text-[#5a2c00]"}`}>
            {[late > 0 && (late === 1 ? "1 поръчка закъснява" : `${late} поръчки закъсняват`), now.length > late && `${now.length - late} за днес`].filter(Boolean).join(", ")}
          </h2>
          <ul className="divide-y divide-line">{now.map(row)}</ul>
        </>
      )}
      {later.length > 0 && (
        <details className={`group ${now.length > 0 ? "border-t border-line" : ""}`}>
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 py-2.5 text-[0.95rem] font-semibold [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 flex-1">
              Предстоят за дата: {later.length} <span className="font-normal text-ink-soft">най-близката е {shipDayName(later[0].shipOn!, today)}</span>
            </span>
            <ChevronDown className="h-5 w-5 shrink-0 transition group-open:rotate-180" aria-hidden />
          </summary>
          <ul className="divide-y divide-line border-t border-line">{later.map(row)}</ul>
        </details>
      )}
    </section>
  );
}
