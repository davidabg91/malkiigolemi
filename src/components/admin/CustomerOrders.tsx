import { ArrowDown, ChevronDown, History } from "lucide-react";
import Link from "next/link";
import { FacebookTag } from "@/components/admin/OrderBits";
import { StatusPill } from "@/components/StatusPill";
import { type CustomerOrder, type CustomerOrders, turnOf } from "@/lib/customer-orders";
import { formatDate, formatPrice, nthOrder } from "@/lib/format";
import { shownStatus } from "@/lib/stripe";

const cancelledText = (n: number) => `${n} ${n === 1 ? "отказана" : "отказани"}`;

/** In the list: which order in turn it is for its customer. Nothing for a first one. */
export function OrderTurn({ earlier }: { earlier: CustomerOrder[] | undefined }) {
  if (!earlier?.length) return null;
  const { nth, cancelled } = turnOf(earlier);
  if (nth === 1 && cancelled === 0) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-xs font-bold leading-none">
      {nth > 1 && <span className="whitespace-nowrap rounded-full bg-[#5b2a6e] px-2.5 py-1.5 text-white">{nthOrder(nth)}</span>}
      {cancelled > 0 && <span className="whitespace-nowrap rounded-full bg-sand px-2.5 py-1.5 text-ink-soft">преди: {cancelledText(cancelled)}</span>}
    </span>
  );
}

/** At the top of an order's page: the same, and a way down to the other orders. */
export function OrderTurnLink({ orders }: { orders: CustomerOrders }) {
  const { earlier, later } = orders;
  if (!earlier.length && !later.length) return null;
  return (
    <a href="#drugi-porachki" className="mt-1.5 inline-flex min-h-11 flex-wrap items-center gap-x-2.5 gap-y-2 text-sm font-semibold">
      <OrderTurn earlier={earlier} />
      <span className="inline-flex items-center gap-1 underline underline-offset-4">
        {!earlier.length ? "Има и по-нова поръчка" : earlier.length === 1 ? "Виж предишната" : "Виж предишните"}
        <ArrowDown className="h-4 w-4 shrink-0" aria-hidden />
      </span>
    </a>
  );
}

/** How many are in sight at once; the rest are folded under them. */
const IN_SIGHT = 3;

type Goods = Map<number, string>;

function Rows({ list, goods }: { list: CustomerOrder[]; goods: Goods }) {
  return (
    <ul className="divide-y divide-line">
      {list.map((o) => (
        <li key={o.id}>
          <Link href={`/admin/porachki/${o.id}`} className="-mx-2 block rounded-2xl px-2 py-3 transition hover:bg-sand/60 active:bg-sand">
            <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
              <span className="min-w-0">
                <span className="font-bold underline underline-offset-2">{o.number}</span>
                {o.source === "facebook" && <FacebookTag />}
                <span className="mt-0.5 block text-xs text-ink-soft">{formatDate(o.createdAt)}</span>
              </span>
              <span className="flex items-center gap-2.5">
                <StatusPill status={shownStatus(o)} delivery={o.delivery} />
                <span className="font-bold tabular-nums">{formatPrice(o.total)}</span>
              </span>
            </span>
            {goods.get(o.id) && <span className="mt-1.5 line-clamp-2 text-sm">{goods.get(o.id)}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Fold({ list, goods }: { list: CustomerOrder[]; goods: Goods }) {
  const rest = list.length - IN_SIGHT;
  return (
    <>
      <Rows list={list.slice(0, IN_SIGHT)} goods={goods} />
      {rest > 0 && (
        <details className="group border-t border-line">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
            <ChevronDown className="h-4 w-4 shrink-0 transition group-open:rotate-180" aria-hidden />
            {rest === 1 ? "Още 1 поръчка" : `Още ${rest} поръчки`}
          </summary>
          <Rows list={list.slice(IN_SIGHT)} goods={goods} />
        </details>
      )}
    </>
  );
}

/** On an order's page: which one in turn it is for the customer, and their other orders, the newest first. */
export function CustomerOrdersPanel({ orders, goods }: { orders: CustomerOrders; goods: Goods }) {
  const { earlier, later } = orders;
  if (!earlier.length && !later.length) return null;
  const { nth, cancelled } = turnOf(earlier);
  return (
    <section id="drugi-porachki" className="scroll-mt-40 rounded-card bg-paper p-5 shadow-soft">
      <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
        <History className="h-5 w-5 shrink-0" aria-hidden />
        {nth === 1 ? "Първа поръчка на клиента" : `${nthOrder(nth)} на клиента`}
      </h2>
      {cancelled > 0 && <p className="mt-1 text-sm text-ink-soft">Преди нея има {cancelledText(cancelled)}, {cancelled === 1 ? "която не се брои" : "които не се броят"}.</p>}
      {earlier.length > 0 && (
        <>
          <h3 className="mt-3 text-sm font-semibold text-ink-soft">{earlier.length === 1 ? "Предишна поръчка" : `Предишни поръчки (${earlier.length})`}</h3>
          <Fold list={earlier.toReversed()} goods={goods} />
        </>
      )}
      {later.length > 0 && (
        <>
          <h3 className="mt-3 text-sm font-semibold text-ink-soft">{later.length === 1 ? "По-нова поръчка" : `По-нови поръчки (${later.length})`}</h3>
          <Fold list={later.toReversed()} goods={goods} />
        </>
      )}
    </section>
  );
}
