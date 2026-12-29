import { and, asc, desc, eq, inArray, like, ne, not, or, sql, type SQL } from "drizzle-orm";
import { Check, ChevronDown, Search, SlidersHorizontal, Store, X } from "lucide-react";
import { setOrderCollected } from "@/actions/admin";
import type { Metadata } from "next";
import { after } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import { AdminSkeleton, PageTitle, Panel, td, th } from "@/components/admin/bits";
import { CallButton } from "@/components/admin/CallButton";
import { BULK_FORM, BulkStatusBar, SelectAllOrders } from "@/components/admin/BulkStatus";
import { OrderTurn } from "@/components/admin/CustomerOrders";
import { FlagBadge } from "@/components/admin/Flag";
import { LoadMore } from "@/components/admin/LoadMore";
import { ShipReminders } from "@/components/admin/ShipReminders";
import { AdminNoteLine, CourierMark, DueOnDelivery, FacebookTag, OrderCarrier, OrderThumb, PaymentBadge, ShipDayTag, ShipmentSign, type ThumbProduct } from "@/components/admin/OrderBits";
import { RefreshOnce } from "@/components/admin/RefreshOnce";
import { StatusPill } from "@/components/StatusPill";
import { btn } from "@/components/ui";
import { db } from "@/db";
import { fillOrderSearchKeys } from "@/db/order-search";
import { brands, type Order, ORDER_STATUSES, orderItems, orders, type OrderStatus, products } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { CANCELLED_KEEP_DAYS } from "@/lib/cancelled-orders";
import { findFlag, getFlagIndex } from "@/lib/flags";
import { formatDate, formatPrice } from "@/lib/format";
import { type CourierId, COURIERS } from "@/lib/couriers";
import { sofiaDay } from "@/lib/season";
import { ordersOfCustomers } from "@/lib/customer-orders";
import { callsAbout } from "@/lib/order-events";
import { DELIVERY_METHODS } from "@/lib/site";
import { shipmentsStale, syncShipmentsIfStale } from "@/lib/shipments";
import { awaitingPaymentSql, shownStatus } from "@/lib/stripe";
import { nameQueryParts } from "@/lib/name-key";
import { searchVariants } from "@/lib/translit";
import { goodsKey, goodsOfLine, lineIsGoods, openFbOrder, parseGoodsKey, supplyCount, supplyOf } from "@/lib/fb-supply";
import { lineName } from "@/lib/product-colors";

export const metadata: Metadata = { title: "Поръчки" };

/**
 * Orders matching a free-text search: number, name, email, city or phone.
 * Every word must be found somewhere. Names and the city are compared by their search key (lib/name-key.ts),
 * so „Дейвид“, „deivid“ and „Deyvid“ find each other; the number and e-mail by the word as typed or transliterated
 * (case variants too, as SQLite only ignores case for a–z).
 */
function searchWhere(q: string): SQL | undefined {
  const text = q.trim().replace(/[%_]/g, "");
  if (!text) return undefined;

  const words = text.split(/\s+/).filter(Boolean);
  const conds: SQL[] = [
    and(
      ...words.map((w) => {
        const parts = nameQueryParts(w);
        return or(
          parts.length ? and(...parts.map((readings) => or(...readings.map((r) => like(orders.searchKey, `%${r}%`))))) : undefined,
          ...searchVariants(w).flatMap((f) => [
            like(orders.number, `%${f}%`),
            like(orders.email, `%${f}%`),
            // The number of an order that was put into this one finds this one.
            sql`exists (select 1 from orders m where m.merged_into_id = ${orders.id} and m.number like ${`%${f}%`})`,
          ]),
        );
      }),
    )!,
  ];

  // Also match linked registered user profile (name or email) in case recipient name differed
  const forms = searchVariants(text);
  const userForms = forms.slice(0, 12);
  const userChecks = userForms.flatMap((f) => [
    sql`users.name like ${`%${f}%`}`,
    sql`users.email like ${`%${f}%`}`,
  ]);
  if (userChecks.length > 0) {
    conds.push(
      sql`exists (select 1 from users where users.id = ${orders.userId} and (${sql.join(userChecks, sql` or `)}))`
    );
  }

  const digits = text.replace(/\D/g, "");
  if (digits.length >= 3) {
    const phone = sql`replace(replace(replace(replace(${orders.phone}, ' ', ''), '-', ''), '+', ''), '/', '')`;
    conds.push(sql`${phone} like ${`%${digits}%`}`);
    if (digits.startsWith("0")) conds.push(sql`${phone} like ${`%${digits.slice(1)}%`}`);
  }

  return or(...conds);
}

/**
 * The two halves of the list, which are never mixed: the orders from the site, with which the page opens, and those
 * gathered from the Facebook group, by the bot or by hand. Only a search goes through both („Навсякъде“).
 */
const SOURCES = {
  sait: { label: "От сайта", where: ne(orders.source, "facebook") },
  fb: { label: "Facebook и бота", where: eq(orders.source, "facebook") },
} as const;
type Source = keyof typeof SOURCES;

/** How many lines of the order are in a state; `i` is the order's lines. */
const linesWhere = (cond: string) => sql<number>`(select count(*) from order_items i where i.order_id = ${orders.id} and ${sql.raw(cond)})`;
const WAITING = linesWhere("i.arrived_at is null");
const ARRIVED = linesWhere("i.arrived_at is not null");

/** Orders from the Facebook group by which of their goods are in the shop (lib/fb-supply.ts). */
const SUPPLY_FILTERS = {
  partial: { label: "Част от продуктите са тук", where: sql`${ARRIVED} > 0 and ${WAITING} > 0` },
  arrived: { label: "Всичко е тук", where: sql`${ARRIVED} > 0 and ${WAITING} = 0` },
} as const;
type SupplyFilter = keyof typeof SUPPLY_FILTERS;

/**
 * Store pickup orders waiting for their customer: marked "Готова за взимане", in "Чака в магазина", or from the group
 * with all their goods in the shop.
 */
const READY_FOR_PICKUP = sql`${orders.delivery} = 'store' and ${orders.status} in ('new', 'confirmed', 'shipped') and ${orders.trackingNumber} is null and (${orders.readyAt} is not null or ${orders.status} = 'shipped' or (${orders.source} = 'facebook' and ${ARRIVED} > 0 and ${WAITING} = 0))`;
/** Since when such an order waits: marked ready, else when the last of its goods came, else when it was made. */
const READY_SINCE = sql`coalesce(${orders.readyAt}, (select max(i.arrived_at) from order_items i where i.order_id = ${orders.id}), ${orders.createdAt})`;

/** Orders by how they are paid; the unpaid ones have their own button in the menu. */
const PAYMENT_FILTERS = {
  platena: { label: "Платени с карта", where: sql`${orders.payment} = 'card' and ${orders.paidAt} is not null and ${orders.refundedAt} is null` },
  nalozhen: { label: "Наложен платеж", where: sql`${orders.payment} <> 'card' and ${orders.delivery} <> 'store'` },
} as const;
type PaymentFilter = keyof typeof PAYMENT_FILTERS;

/** Orders by who carries them: a courier, or nobody ("magazin": the customer comes to the shop). */
const COURIER_IDS = Object.keys(COURIERS) as CourierId[];
const CARRIERS = [...COURIER_IDS, "magazin"] as const;
type Carrier = (typeof CARRIERS)[number];
const carrierWhere = (k: Carrier) => (k === "magazin" ? sql`${orders.delivery} = 'store'` : sql`${orders.courier} = ${k} and ${orders.delivery} <> 'store'`);

/** The longer an order waits in the shop, the warmer its row: under a day green, from a week on red. */
const WAIT_LEVELS = [
  { hours: 24, row: "", pill: "bg-[#cdebd3] text-[#0f3d26]" },
  { hours: 72, row: "bg-sun/15", pill: "bg-sun/70 text-ink" },
  { hours: 120, row: "bg-[#ff9a3c]/15", pill: "bg-[#ff9a3c]/80 text-ink" },
  { hours: 168, row: "bg-tomato/10", pill: "bg-tomato/40 text-[#6b1606]" },
  { hours: Infinity, row: "bg-tomato/20", pill: "bg-tomato text-white" },
];
/** The moment the list is drawn, for how long orders have waited (read outside the component). */
const pageTime = () => Date.now();
const waitLevel = (ms: number) => WAIT_LEVELS.find((l) => ms < l.hours * 3_600_000)!;
const waited = (ms: number) => {
  const hours = Math.floor(ms / 3_600_000);
  if (hours < 1) return "под час";
  if (hours < 24) return `${hours} ч`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "1 ден" : `${days} дни`;
};

/** How many orders the list shows at first, and how many more each "Зареди още" adds. */
const PAGE = 20;

type ListLine = { productId: number | null; name: string; color: string | null; qty: number; arrivedAt: Date | null };
const DOT = { arrived: "bg-[#2f8a4c]", waiting: "bg-[#b9b2a3]" } as const;
const DOT_TITLE = { arrived: "в магазина", waiting: "очаква се" } as const;

/** The products of an order in the list, with their pictures: up to four, then how many more; for an order from the group, a dot says where each is. */
function OrderProducts({ lines, fromGroup, visuals }: { lines: ListLine[]; fromGroup: boolean; visuals: Map<number, ThumbProduct> }) {
  return (
    <>
      <ul className="space-y-1.5">
        {lines.slice(0, 4).map((l, i) => (
          <li key={i} className="flex items-center gap-2.5">
            <OrderThumb product={l.productId != null ? visuals.get(l.productId) : undefined} className="h-10 w-10 rounded-lg" />
            {fromGroup && <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[supplyOf(l)]}`} title={DOT_TITLE[supplyOf(l)]} aria-hidden />}
            <span className="min-w-0 flex-1 leading-snug">
              <span className="line-clamp-2">{lineName(l.name, l.color)}</span>
            </span>
            {/* More than one piece stands out: that is what is missed when the parcel is packed. */}
            <span className={`shrink-0 tabular-nums ${l.qty > 1 ? "rounded-md bg-ink px-1.5 py-0.5 text-xs font-bold text-white" : "text-ink-soft"}`}>× {l.qty}</span>
          </li>
        ))}
      </ul>
      {lines.length > 4 && <p className="mt-1 text-xs text-ink-soft">и още {lines.length - 4}</p>}
    </>
  );
}

/** An order's status in the list, with where the goods of an order from the group are and, when it waits in the shop, "Взета". */
function OrderStatusBits({ order: o, supply: n }: { order: Order; supply: ReturnType<typeof supplyCount> | undefined }) {
  const open = o.status === "new" || o.status === "confirmed";
  const supplyText =
    !n || o.readyAt || n.total === 0 || !open || o.trackingNumber
      ? null
      : n.arrived === n.total
        ? "всичко е в магазина"
        : n.arrived > 0
          ? `в магазина ${n.arrived} от ${n.total} бр`
          : null;
  const tone = n && n.arrived === n.total ? "text-[#0f3d26]" : n && n.arrived > 0 ? "text-[#7a4b00]" : "text-ink-soft";
  return (
    <div>
      <StatusPill status={shownStatus(o)} delivery={o.delivery} />
      <ShipmentSign order={o} />
      {o.readyAt && open && <p className="mt-1 text-[11px] font-semibold text-[#0f3d26]">готова за взимане</p>}
      {supplyText && <p className={`mt-1 text-[11px] font-semibold ${tone}`}>{supplyText}</p>}
      {o.status === "cancelled" && o.note?.includes("Отказана от клиента") && <p className="mt-1 text-[11px] font-semibold text-red-700">от клиента</p>}
      {/* Waiting in the shop: one click when the customer takes it. */}
      {o.delivery === "store" && ((o.readyAt && open) || o.status === "shipped") && (
        <form action={setOrderCollected.bind(null, o.id)} className="relative z-10 mt-1.5">
          <button
            type="submit"
            className="inline-flex h-9 items-center gap-1 rounded-full bg-forest px-3.5 text-xs font-semibold text-cream transition hover:opacity-90 md:h-8 md:px-3"
            title="Клиентът взе поръчката: статусът става „Взета“"
          >
            <Check className="h-3.5 w-3.5" aria-hidden />
            Взета
          </button>
        </form>
      )}
    </div>
  );
}

/** How long an order has waited in the shop, coloured by how long. */
function WaitingPill({ since, now, level }: { since: number; now: number; level: (typeof WAIT_LEVELS)[number] }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${level.pill}`} title={`Чака от ${formatDate(new Date(since))}`}>
      чака от {waited(now - since)}
    </span>
  );
}

async function AdminOrders({ searchParams }: Pick<PageProps<"/admin/porachki">, "searchParams">) {
  await requireAdmin();
  // Ask Econt where its parcels are without slowing the page down; the list then draws itself once more with the answer.
  const stale = await shipmentsStale(10);
  if (stale) after(() => syncShipmentsIfStale(10));
  const sp = await searchParams;
  // "awaiting" is not a status of its own: new card orders that are not paid yet. They are left out of "Нови".
  // "Готови за взимане" (the ones waiting longest first) is a button of its own in the menu, next to the statuses.
  const gotovi = sp.gotovi === "1";
  const status = gotovi ? undefined : (["awaiting", ...ORDER_STATUSES] as const).find((s) => s === sp.status);
  const awaiting = awaitingPaymentSql();
  const statusWhere = status === "awaiting" ? awaiting : status === "new" ? and(eq(orders.status, "new"), not(awaiting)) : status ? eq(orders.status, status) : undefined;
  const q = (typeof sp.q === "string" ? sp.q : "").trim().slice(0, 80);
  const searchText = searchWhere(q);
  // Orders new or renamed since the last search get their search key first.
  if (searchText) await fillOrderSearchKeys(db);
  // Orders from the group by where their goods are, and by one product (and colour) in them.
  const fb = (Object.keys(SUPPLY_FILTERS) as SupplyFilter[]).find((k) => k === sp.fb);
  const stoka = typeof sp.stoka === "string" ? sp.stoka : "";
  const goods = stoka ? parseGoodsKey(stoka) : null;
  const withGoods = goods ? sql`exists (select 1 from ${orderItems} where ${orderItems.orderId} = ${orders.id} and ${lineIsGoods(goods)})` : undefined;
  const payment = (Object.keys(PAYMENT_FILTERS) as PaymentFilter[]).find((k) => k === sp.plashtane);
  const carrier = CARRIERS.find((k) => k === sp.kurier);
  const filters = [fb, stoka, payment, carrier].filter(Boolean).length;
  // Null is both, for a search in which no half is chosen. Where the goods are is known only for the ones from the group.
  const source: Source | null = fb || stoka ? "fb" : sp.ot === "sait" || sp.ot === "fb" ? sp.ot : q ? null : "sait";
  const chosen = and(source ? SOURCES[source].where : undefined, searchText, withGoods, payment && PAYMENT_FILTERS[payment].where, carrier && carrierWhere(carrier));
  // How many orders to show. Only the list is cut: the search, the filters and the counts go through all the orders.
  const shown = Math.max(1, Math.min(500, Math.ceil(Number(sp.broi) / PAGE) || 1)) * PAGE;
  // An order put into another one is not in the list: its products and money are in that one.
  const search = and(ne(orders.status, "merged"), chosen, fb ? and(openFbOrder, SUPPLY_FILTERS[fb].where) : undefined);

  const [list, counts, flags, supplyCounts, goodsChoices, [readyRow], halves] = await Promise.all([
    db
      .select()
      .from(orders)
      .where(and(search, gotovi ? READY_FOR_PICKUP : statusWhere))
      .orderBy(gotovi ? asc(READY_SINCE) : desc(orders.createdAt), desc(orders.id))
      .limit(shown),
    // The counts in the menu follow the search and the filters, so they say how many matches each status has.
    db
      .select({ status: orders.status, n: sql<number>`count(*)`, awaiting: sql<number>`coalesce(sum(${awaiting}), 0)` })
      .from(orders)
      .where(search)
      .groupBy(orders.status),
    getFlagIndex(),
    // How many open orders from the group are in each state of their goods, within the search.
    Promise.all(
      (Object.keys(SUPPLY_FILTERS) as SupplyFilter[]).map(async (k) => {
        const [row] = await db
          .select({ n: sql<number>`count(*)` })
          .from(orders)
          .where(and(chosen, openFbOrder, SUPPLY_FILTERS[k].where));
        return [k, Number(row?.n ?? 0)] as const;
      }),
    ).then((rows) => Object.fromEntries(rows) as Record<SupplyFilter, number>),
    // The products in open orders from the group, for the product filter.
    source === "sait"
      ? []
      : db
          .select({
            productId: orderItems.productId,
            fbPostId: orderItems.fbPostId,
            name: sql<string>`max(${orderItems.name})`,
            color: orderItems.color,
            pieces: sql<number>`coalesce(sum(${orderItems.qty}), 0)`,
          })
          .from(orderItems)
          .innerJoin(orders, eq(orders.id, orderItems.orderId))
          .where(openFbOrder)
          .groupBy(
            sql`case when ${orderItems.productId} is not null then 'p' || ${orderItems.productId} when ${orderItems.fbPostId} is not null then 'f' || ${orderItems.fbPostId} else 'n' || ${orderItems.name} end`,
            orderItems.color,
          ),
    // How many orders wait in the shop for their customer, within the search.
    db
      .select({ n: sql<number>`count(*)` })
      .from(orders)
      .where(and(search, READY_FOR_PICKUP)),
    // What each half of the list has: all that the search found, and the new ones among them.
    db
      .select({ fb: sql<number>`${orders.source} = 'facebook'`, n: sql<number>`count(*)`, fresh: sql<number>`coalesce(sum(${orders.status} = 'new' and not ${awaiting}), 0)` })
      .from(orders)
      .where(and(ne(orders.status, "merged"), searchText))
      .groupBy(sql`${orders.source} = 'facebook'`),
  ]);
  const halfOf = (k: Source) => {
    const row = halves.find((h) => Boolean(Number(h.fb)) === (k === "fb"));
    return { n: Number(row?.n ?? 0), fresh: Number(row?.fresh ?? 0) };
  };
  const readyCount = Number(readyRow?.n ?? 0);
  const awaitingCount = counts.reduce((sum, c) => sum + Number(c.awaiting), 0);
  const countOf = (s: OrderStatus) => (counts.find((c) => c.status === s)?.n ?? 0) - (s === "new" ? awaitingCount : 0);
  const all = counts.reduce((sum, c) => sum + c.n, 0);
  const choices = goodsChoices
    .map((g) => ({ key: goodsKey(goodsOfLine(g)), label: `${lineName(g.name, g.color)} · ${g.pieces} бр` }))
    .sort((a, b) => a.label.localeCompare(b.label, "bg"));
  const goodsLabel = choices.find((c) => c.key === stoka)?.label.replace(/ · \d+ бр$/, "");

  // The products of each listed order, and where the goods of an order from the group are.
  const listedIds = list.map((o) => o.id);
  const [calls, customers] = await Promise.all([callsAbout(listedIds), ordersOfCustomers(list)]);
  const allLines = listedIds.length
    ? await db
        .select({ orderId: orderItems.orderId, productId: orderItems.productId, name: orderItems.name, color: orderItems.color, qty: orderItems.qty, arrivedAt: orderItems.arrivedAt })
        .from(orderItems)
        .where(inArray(orderItems.orderId, listedIds))
        .orderBy(asc(orderItems.id))
    : [];
  // The numbers of the orders that were put into them.
  const joined = listedIds.length ? await db.select({ into: orders.mergedIntoId, number: orders.number }).from(orders).where(inArray(orders.mergedIntoId, listedIds)).orderBy(asc(orders.id)) : [];
  const joinedTo = (id: number) =>
    joined
      .filter((j) => j.into === id)
      .map((j) => ` + ${j.number}`)
      .join("");
  const linesOf = new Map<number, typeof allLines>();
  for (const l of allLines) linesOf.set(l.orderId, [...(linesOf.get(l.orderId) ?? []), l]);
  // Their pictures. A line typed in from Facebook has no product, and a product may have been deleted since.
  const productIds = [...new Set(allLines.map((l) => l.productId).filter((v): v is number => v != null))];
  const visuals = new Map<number, ThumbProduct>(
    (productIds.length
      ? await db
          .select({ id: products.id, name: products.name, image: products.image, pack: products.pack, color: products.color, brand: brands.name })
          .from(products)
          .leftJoin(brands, eq(products.brandId, brands.id))
          .where(inArray(products.id, productIds))
      : []
    ).map((v) => [v.id, v]),
  );
  const supplyOfOrder = new Map<number, ReturnType<typeof supplyCount>>();
  for (const o of list) if (o.source === "facebook") supplyOfOrder.set(o.id, supplyCount(linesOf.get(o.id) ?? []));

  // Since when an order waits in the shop for its customer (as READY_FOR_PICKUP and READY_SINCE say), or null.
  const now = pageTime();
  const today = sofiaDay(new Date(now));
  const readySince = (o: (typeof list)[number]) => {
    if (o.delivery !== "store" || !["new", "confirmed", "shipped"].includes(o.status) || o.trackingNumber) return null;
    const n = supplyOfOrder.get(o.id);
    const allHere = Boolean(n && n.total > 0 && n.arrived === n.total);
    if (!o.readyAt && o.status !== "shipped" && !allHere) return null;
    const lastCame = Math.max(0, ...(linesOf.get(o.id) ?? []).map((l) => l.arrivedAt?.getTime() ?? 0));
    return o.readyAt?.getTime() ?? (lastCame || o.createdAt.getTime());
  };

  const chip = (active: boolean) =>
    `inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-full px-3.5 text-sm font-medium transition ${active ? "bg-forest text-white" : "bg-paper shadow-soft hover:bg-lime"}`;
  // The logos keep their light ground when chosen; a dark ring says so instead.
  const logoChip = (active: boolean) =>
    `inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-2xl bg-paper px-3.5 text-sm font-semibold transition ${active ? "ring-2 ring-ink" : "shadow-soft hover:bg-lime"}`;

  // Everything chosen on the page, by its name in the address. A link changes some of it and keeps the rest.
  const current = { ot: source === "sait" && !q ? "" : (source ?? ""), gotovi: gotovi ? "1" : "", status: status ?? "", plashtane: payment ?? "", kurier: carrier ?? "", fb: fb ?? "", stoka, q };
  type Chosen = keyof typeof current;
  const href = (change: Partial<Record<Chosen, string>>) => {
    const qs = new URLSearchParams(Object.entries({ ...current, ...change }).filter(([, v]) => v));
    const str = qs.toString();
    return str ? `/admin/porachki?${str}` : "/admin/porachki";
  };
  /** The same for a form: what it does not ask about itself goes along hidden. */
  const keep = (own: Chosen) => (Object.keys(current) as Chosen[]).filter((k) => k !== own && current[k]).map((k) => <input key={k} type="hidden" name={k} value={current[k]} />);

  // The chosen filters, each with the link that takes it off.
  const picked: { label: string; off: Partial<Record<Chosen, string>> }[] = [
    ...(payment ? [{ label: PAYMENT_FILTERS[payment].label, off: { plashtane: "" } }] : []),
    ...(carrier ? [{ label: carrier === "magazin" ? "От магазина" : COURIERS[carrier].name, off: { kurier: "" } }] : []),
    ...(fb ? [{ label: `Facebook: ${SUPPLY_FILTERS[fb].label.toLowerCase()}`, off: { fb: "" } }] : []),
    ...(stoka ? [{ label: goodsLabel ?? "избраният продукт", off: { stoka: "" } }] : []),
  ];

  // The menu. The coloured ones, in the colours of the status signs below, are those that wait for something to be done.
  const menu = [
    { key: "new", label: "Нови", n: countOf("new"), tone: "bg-[#ffe9b0] text-[#5a4300]", title: "Още не са обработени" },
    { key: "awaiting", label: "Чакат плащане", n: awaitingCount, tone: "bg-[#ffd9d3] text-[#7a120d]", title: "Избрали са плащане с карта, но още не са платили. Не ги изпращай." },
    { key: "confirmed", label: "Потвърдени", n: countOf("confirmed"), tone: "bg-[#cde5f6] text-[#0c3350]", title: "Потвърдени, още не са изпратени" },
    { key: "gotovi", label: "За взимане", n: readyCount, tone: "bg-[#cdebd3] text-[#0f3d26]", title: "Чакат клиента в магазина: най-дълго чакащите отгоре" },
    { key: "shipped", label: "Изпратени", n: countOf("shipped"), tone: "bg-[#e2d8f7] text-[#2f1f5c]", title: "При куриера или чакат в магазина" },
    { key: "delivered", label: "Доставени", n: countOf("delivered"), tone: "", title: "Доставени или взети от магазина" },
    { key: "cancelled", label: "Отказани", n: countOf("cancelled"), tone: "", title: "Отказани поръчки" },
    { key: "", label: "Всички", n: all, tone: "", title: "Всички поръчки" },
  ];

  // The halves of the list. Going to the other one keeps the open status and takes the filters off.
  const noFilters = { plashtane: "", kurier: "", fb: "", stoka: "" };
  const halfTabs = [
    ...(q ? [{ key: null, label: "Навсякъде", ...{ n: halfOf("sait").n + halfOf("fb").n, fresh: 0 }, ot: "" }] : []),
    { key: "sait" as const, label: SOURCES.sait.label, ...halfOf("sait"), ot: q ? "sait" : "" },
    { key: "fb" as const, label: SOURCES.fb.label, ...halfOf("fb"), ot: "fb" },
  ];

  // How many there are in the open part of the menu, and so how many the list does not show yet.
  const total = menu.find((m) => m.key === (gotovi ? "gotovi" : (status ?? "")))!.n;
  const left = Math.max(0, total - list.length);
  const selectAll = left > 0 ? `Избери показаните ${list.length}` : "Избери всички";
  const base = href({});

  return (
    <>
      <PageTitle title="Поръчки" />
      {stale && <RefreshOnce seconds={6} />}
      {/* What has to be sent today comes before everything else; a search is about other orders. */}
      {!q && <ShipReminders />}
      {/* A search goes through all the orders, whatever is open below; the menu and the filters then narrow what it found. */}
      <form action="/admin/porachki" role="search" className="mb-3 flex max-w-2xl gap-2">
        <label htmlFor="orders-q" className="sr-only">
          Търсене във всички поръчки по име, телефон, номер, имейл или град
        </label>
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-ink-soft" aria-hidden />
          <input
            id="orders-q"
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Търси във всички поръчки"
            autoComplete="off"
            className="field h-12 bg-paper pl-11"
          />
        </div>
        <button type="submit" className={`${btn.primary} px-5`}>
          Търси
        </button>
        {q && (
          <Link href={href({ q: "" })} className={`${btn.ghost} shrink-0 px-4`} aria-label="Изчисти търсенето">
            <X className="h-4 w-4" />
          </Link>
        )}
      </form>

      {/* The orders from the site and those from Facebook, apart. The first is what the page opens with, and is the larger. */}
      <nav aria-label="Откъде са поръчките" className="mb-3">
        <ul className={`grid gap-2 lg:max-w-3xl ${q ? "grid-cols-3" : "grid-cols-[1.35fr_1fr]"}`}>
          {halfTabs.map((h) => {
            const active = source === h.key;
            return (
              <li key={h.label}>
                <Link
                  href={href({ ot: h.ot, ...noFilters })}
                  aria-current={active ? "true" : undefined}
                  className={`flex h-full min-h-14 flex-col items-center justify-center rounded-2xl px-2 py-2 text-center leading-tight transition ${
                    active ? (h.key === "fb" ? "bg-[#1b3f7a] text-white" : "bg-ink text-white") : h.key === "fb" ? "bg-[#e2ecfb] text-[#1b3f7a] hover:brightness-95" : "bg-paper shadow-soft hover:bg-lime"
                  }`}
                >
                  <span className={`font-bold ${q ? "text-sm sm:text-base" : "text-base sm:text-lg"}`}>{h.label}</span>
                  <span className="mt-0.5 text-xs font-semibold tabular-nums opacity-80">{q ? `${h.n} ${h.n === 1 ? "намерена" : "намерени"}` : h.fresh > 0 ? `${h.fresh} ${h.fresh === 1 ? "нова" : "нови"}` : "няма нови"}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* The menu: all of it on the screen at once, also on a phone. */}
      <nav aria-label="Поръчки по статус" className="mb-3">
        <ul className="grid grid-cols-4 gap-2 xl:grid-cols-8">
          {menu.map((m) => {
            const active = m.key === "gotovi" ? gotovi : !gotovi && (status ?? "") === m.key;
            return (
              <li key={m.key}>
                <Link
                  href={href(m.key === "gotovi" ? { gotovi: "1", status: "" } : { gotovi: "", status: m.key })}
                  aria-current={active ? "true" : undefined}
                  title={m.title}
                  className={`flex h-full min-h-[4.25rem] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1.5 text-center transition ${
                    active ? "bg-ink text-white" : m.n > 0 && m.tone ? `${m.tone} hover:brightness-95` : "bg-paper shadow-soft hover:bg-lime"
                  } ${m.n === 0 && !active ? "text-ink-soft" : ""}`}
                >
                  <span className="text-xl font-bold leading-none tabular-nums">{m.n}</span>
                  <span className="text-xs font-semibold leading-tight sm:text-sm">{m.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Everything else one can choose by, folded away until it is needed. A choice folds it again, so the orders are in sight. */}
      <details key={[payment, carrier, fb, stoka].join("|")} className="group mb-3 rounded-2xl bg-paper/70 shadow-soft">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 py-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
          <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">
            Филтри <span className="font-normal text-ink-soft">{source === "sait" ? "плащане, куриер" : "плащане, куриер, продукт"}</span>
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 transition group-open:rotate-180" aria-hidden />
        </summary>
        <div className="space-y-4 px-4 pb-4 pt-1">
          <div>
            <p className="mb-1.5 text-xs font-semibold text-ink-soft">Плащане</p>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(PAYMENT_FILTERS) as PaymentFilter[]).map((k) => (
                <Link key={k} href={href({ plashtane: payment === k ? "" : k })} aria-current={payment === k ? "true" : undefined} className={chip(payment === k)}>
                  <span className={`h-2.5 w-2.5 rounded-full ${k === "platena" ? "bg-[#0b7a12]" : "bg-[#c94f00]"}`} aria-hidden />
                  {PAYMENT_FILTERS[k].label}
                </Link>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-xs font-semibold text-ink-soft">Куриер</p>
            <div className="flex flex-wrap gap-2">
              {CARRIERS.map((k) => (
                <Link key={k} href={href({ kurier: carrier === k ? "" : k })} aria-current={carrier === k ? "true" : undefined} className={logoChip(carrier === k)}>
                  {k === "magazin" ? (
                    <>
                      <Store className="h-4 w-4" aria-hidden />
                      От магазина
                    </>
                  ) : (
                    <CourierMark courier={k} />
                  )}
                </Link>
              ))}
            </div>
          </div>
          {/* Orders from the Facebook group by where their goods are, and by product */}
          {source !== "sait" && (
            <div>
              <p className="mb-1.5 text-xs font-semibold text-[#1b3f7a]">От Facebook</p>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(SUPPLY_FILTERS) as SupplyFilter[]).map((k) => (
                  <Link key={k} href={href({ fb: fb === k ? "" : k })} aria-current={fb === k ? "true" : undefined} className={chip(fb === k)}>
                    {SUPPLY_FILTERS[k].label} <span className="opacity-60">{supplyCounts[k]}</span>
                  </Link>
                ))}
              </div>
              <form action="/admin/porachki" className="mt-2 flex items-center gap-2">
                {keep("stoka")}
                <label htmlFor="orders-goods" className="sr-only">
                  Продукт в поръчките от Facebook
                </label>
                <select id="orders-goods" name="stoka" defaultValue={stoka} className="field h-10 min-w-0 flex-1 bg-paper py-0 sm:max-w-md">
                  <option value="">Всички продукти</option>
                  {stoka && !goodsLabel && <option value={stoka}>избраният продукт</option>}
                  {choices.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <button type="submit" className={`${btn.sm} shrink-0`}>
                  Покажи
                </button>
              </form>
            </div>
          )}
        </div>
      </details>
      {filters > 0 && (
        <ul aria-label="Избрани филтри" className="mb-3 flex flex-wrap gap-2">
          {picked.map((f) => (
            <li key={f.label} className="min-w-0">
              <Link href={href(f.off)} aria-label={`Махни филтъра: ${f.label}`} className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-full bg-forest px-3.5 py-1.5 text-sm font-semibold text-white transition hover:bg-forest-deep">
                <span className="min-w-0 truncate">{f.label}</span>
                <X className="h-4 w-4 shrink-0" aria-hidden />
              </Link>
            </li>
          ))}
          {filters > 1 && (
            <li>
              <Link href={href(noFilters)} className="inline-flex h-10 items-center rounded-full px-3 text-sm font-semibold text-ink-soft underline underline-offset-2 hover:text-ink">
                Махни всички
              </Link>
            </li>
          )}
        </ul>
      )}

      <Panel>
        {list.length === 0 ? (
          <p className="px-5 py-14 text-center text-ink-soft">
            {gotovi && !q && !filters
              ? "Няма поръчки, които чакат клиента в магазина."
              : q
                ? `Няма поръчки за „${q}“${status || filters || gotovi ? " с тези филтри" : ""}.`
                : filters
                  ? `Няма поръчки с тези филтри${goodsLabel ? ` (${goodsLabel})` : ""}.`
                  : "Няма поръчки с този статус."}
          </p>
        ) : (
          <>
            {status === "cancelled" && !gotovi && (
              <p className="px-4 pb-2 pt-3 text-xs text-ink-soft">Които не са плащани и не са изпращани, се трият сами {CANCELLED_KEEP_DAYS} дни след отказването.</p>
            )}
            {gotovi && (
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pb-2 pt-3 text-xs text-ink-soft">
                Чакат клиента от:
                {WAIT_LEVELS.map((l, i) => (
                  <span key={l.hours} className={`rounded-full px-2 py-0.5 font-semibold ${l.pill}`}>
                    {i === 0 ? "под 1 ден" : l.hours === Infinity ? "над 7 дни" : `до ${l.hours / 24} дни`}
                  </span>
                ))}
              </p>
            )}

            {/* On a phone: one card per order, everything readable without scrolling sideways. */}
            <label className="flex cursor-pointer items-center gap-3 border-b border-line px-4 py-3 text-sm text-ink-soft md:hidden">
              <SelectAllOrders />
              {selectAll}
            </label>
            <ul className="divide-y divide-line md:hidden">
              {list.map((o) => {
                const since = readySince(o);
                const level = since != null ? waitLevel(now - since) : null;
                return (
                  // The whole card opens the order; the tick and „Взета“ lie above that.
                  <li key={o.id} className={`relative px-4 py-4 active:bg-sand/60 ${level?.row ?? ""}`}>
                    <div className="flex items-start gap-3">
                      <label className="relative z-10 -m-3 cursor-pointer p-3">
                        <input type="checkbox" form={BULK_FORM} name="ids" value={o.id} aria-label={`Избери ${o.number}`} className="mt-0.5 block h-5 w-5 accent-[#2e2320]" />
                      </label>
                      <div className="min-w-0 flex-1">
                        {/* The customer's name leads: that is how the admin knows the order. */}
                        <div className="flex items-start justify-between gap-3">
                          <p className="min-w-0 break-words text-[1.05rem] font-bold leading-snug">
                            <Link href={`/admin/porachki/${o.id}`} className="after:absolute after:inset-0">
                              {o.name.trim() || o.number}
                            </Link>
                            {findFlag(flags, { userId: o.userId, email: o.email, phone: o.phone }) && <FlagBadge className="ml-2 align-middle" />}
                          </p>
                          <PaymentBadge order={o} />
                        </div>
                        <div className="mt-1.5 empty:hidden">
                          <OrderTurn earlier={customers.get(o.id)?.earlier} />
                        </div>
                        <p className="mt-1 flex min-h-7 flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-soft">
                          <OrderCarrier order={o} />
                          {o.delivery !== "store" && (
                            <span>
                              {DELIVERY_METHODS.find((d) => d.id === o.delivery)?.label ?? o.delivery}
                              {o.city && ` · ${o.city}`}
                            </span>
                          )}
                        </p>
                        <div className="mt-1.5 space-y-1.5 empty:hidden">
                          <ShipDayTag order={o} today={today} />
                          <AdminNoteLine note={o.adminNote} />
                        </div>
                        <div className="mt-2.5 text-sm">
                          <OrderProducts lines={linesOf.get(o.id) ?? []} fromGroup={o.source === "facebook"} visuals={visuals} />
                        </div>
                        <div className="mt-2.5 flex items-end justify-between gap-3">
                          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                            <OrderStatusBits order={o} supply={supplyOfOrder.get(o.id)} />
                            <DueOnDelivery order={o} />
                            {since != null && level && <WaitingPill since={since} now={now} level={level} />}
                          </div>
                          <p className="shrink-0 text-lg font-bold leading-tight tabular-nums">{formatPrice(o.total)}</p>
                        </div>
                        <p className="mt-1.5 text-xs text-ink-soft">
                          {o.number}
                          {joinedTo(o.id)} · {formatDate(o.createdAt)}
                          {o.source === "facebook" && <FacebookTag />}
                        </p>
                        {o.phone && (
                          <div className="mt-3">
                            <CallButton id={o.id} phone={o.phone} called={calls.get(o.id) ?? null} />
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* On a computer: the table. */}
            <div className="hidden overflow-x-auto p-1 md:block">
            <table className="w-full min-w-[54rem] text-[0.95rem] max-2xl:[&_td]:px-2.5 max-2xl:[&_th]:px-2.5">
              <thead>
                <tr>
                  <th className={`${th} w-10`}>
                    <SelectAllOrders />
                  </th>
                  <th className={th}>Клиент</th>
                  <th className={th}>Продукти</th>
                  <th className={th}>Доставка</th>
                  <th className={th}>Плащане</th>
                  <th className={th}>Статус</th>
                  <th className={`${th} text-right`}>Сума</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {list.map((o) => {
                  const since = readySince(o);
                  const level = since != null ? waitLevel(now - since) : null;
                  const lines = linesOf.get(o.id) ?? [];
                  return (
                  <tr key={o.id} className={`transition ${level?.row ?? ""} hover:bg-sand/60`}>
                    <td className={td}>
                      <input type="checkbox" form={BULK_FORM} name="ids" value={o.id} aria-label={`Избери ${o.number}`} className="h-5 w-5 accent-[#2e2320]" />
                    </td>
                    <td className={td}>
                      <Link href={`/admin/porachki/${o.id}`} className="font-bold hover:underline">
                        {o.name.trim() || o.number}
                      </Link>
                      {findFlag(flags, { userId: o.userId, email: o.email, phone: o.phone }) && <FlagBadge className="ml-2 align-middle" />}
                      <div className="my-1.5 empty:hidden">
                        <OrderTurn earlier={customers.get(o.id)?.earlier} />
                      </div>
                      <p className="mt-0.5 text-xs text-ink-soft">
                        {o.number}
                        {joinedTo(o.id)}
                        {o.source === "facebook" && <FacebookTag />}
                      </p>
                      <p className="text-xs text-ink-soft">{formatDate(o.createdAt)}</p>
                      {o.phone && (
                        <div className="mt-2">
                          <CallButton id={o.id} phone={o.phone} called={calls.get(o.id) ?? null} />
                        </div>
                      )}
                    </td>
                    <td className={`${td} min-w-[14.5rem] max-w-[20rem] text-sm`}>
                      <div className="mb-2 space-y-1.5 empty:hidden">
                        <ShipDayTag order={o} today={today} />
                        <AdminNoteLine note={o.adminNote} />
                      </div>
                      <OrderProducts lines={lines} fromGroup={o.source === "facebook"} visuals={visuals} />
                    </td>
                    <td className={td}>
                      <OrderCarrier order={o} />
                      {o.delivery !== "store" && (
                        <p className="mt-1 text-xs text-ink-soft">
                          {DELIVERY_METHODS.find((d) => d.id === o.delivery)?.label ?? o.delivery}
                          <br />
                          {o.city}
                        </p>
                      )}
                    </td>
                    <td className={td}>
                      <PaymentBadge order={o} />
                      {(o.dueOnDelivery > 0 || o.refundDue > 0) && (
                        <p className="mt-1.5">
                          <DueOnDelivery order={o} />
                        </p>
                      )}
                    </td>
                    <td className={td}>
                      <OrderStatusBits order={o} supply={supplyOfOrder.get(o.id)} />
                      {since != null && level && (
                        <p className="mt-1.5">
                          <WaitingPill since={since} now={now} level={level} />
                        </p>
                      )}
                    </td>
                    <td className={`${td} whitespace-nowrap text-right font-bold tabular-nums`}>{formatPrice(o.total)}</td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
            </div>

            {left > 0 && (
              <LoadMore
                href={`${base}${base.includes("?") ? "&" : "?"}broi=${shown + PAGE}`}
                text={`Зареди още ${Math.min(PAGE, left)}`}
                note={`Показани са ${list.length} от ${total}`}
              />
            )}
          </>
        )}
      </Panel>
      {list.length > 0 && <BulkStatusBar />}
    </>
  );
}

export default function Page({ searchParams }: PageProps<"/admin/porachki">) {
  return (
    <Suspense fallback={<AdminSkeleton />}>
      <AdminOrders searchParams={searchParams} />
    </Suspense>
  );
}
