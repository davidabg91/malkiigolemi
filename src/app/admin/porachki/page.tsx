import { and, asc, desc, eq, inArray, like, not, or, sql, type SQL } from "drizzle-orm";
import { Check, PackageCheck, Search, X } from "lucide-react";
import { setOrderCollected } from "@/actions/admin";
import type { Metadata } from "next";
import { after } from "next/server";
import Link from "next/link";
import { Fragment, Suspense } from "react";
import { AdminSkeleton, PageTitle, Panel, td, th } from "@/components/admin/bits";
import { BULK_FORM, BulkStatusBar, SelectAllOrders } from "@/components/admin/BulkStatus";
import { FlagBadge } from "@/components/admin/Flag";
import { StatusPill } from "@/components/StatusPill";
import { btn } from "@/components/ui";
import { db } from "@/db";
import { fillOrderSearchKeys } from "@/db/order-search";
import { type Order, ORDER_STATUSES, orderItems, orders, type OrderStatus } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { findFlag, getFlagIndex } from "@/lib/flags";
import { formatDate, formatPrice } from "@/lib/format";
import { DELIVERY_METHODS, ORDER_STATUS_LABELS, orderStatusLabel } from "@/lib/site";
import { syncShipmentsIfStale } from "@/lib/shipments";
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
          ...searchVariants(w).flatMap((f) => [like(orders.number, `%${f}%`), like(orders.email, `%${f}%`)]),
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

type ListLine = { name: string; color: string | null; qty: number; arrivedAt: Date | null };
const DOT = { arrived: "bg-[#2f8a4c]", waiting: "bg-[#b9b2a3]" } as const;
const DOT_TITLE = { arrived: "в магазина", waiting: "очаква се" } as const;

/** The products of an order in the list: up to four, then how many more; for an order from the group, a dot says where each is. */
function OrderProducts({ lines, fromGroup }: { lines: ListLine[]; fromGroup: boolean }) {
  return (
    <>
      <ul className="space-y-0.5">
        {lines.slice(0, 4).map((l, i) => (
          <li key={i} className="flex items-start gap-1.5">
            {fromGroup && <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT[supplyOf(l)]}`} title={DOT_TITLE[supplyOf(l)]} aria-hidden />}
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 md:line-clamp-1">{lineName(l.name, l.color)}</span>
            </span>
            <span className="shrink-0 tabular-nums text-ink-soft">× {l.qty}</span>
          </li>
        ))}
      </ul>
      {lines.length > 4 && <p className="mt-0.5 text-xs text-ink-soft">и още {lines.length - 4}</p>}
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
      {o.readyAt && open && <p className="mt-1 text-[11px] font-semibold text-[#0f3d26]">готова за взимане</p>}
      {supplyText && <p className={`mt-1 text-[11px] font-semibold ${tone}`}>{supplyText}</p>}
      {o.status === "cancelled" && o.note?.includes("Отказана от клиента") && <p className="mt-1 text-[11px] font-semibold text-red-700">от клиента</p>}
      {/* Waiting in the shop: one click when the customer takes it. */}
      {o.delivery === "store" && ((o.readyAt && open) || o.status === "shipped") && (
        <form action={setOrderCollected.bind(null, o.id)} className="mt-1.5">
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
  // Bring Econt shipments up to date for the next look, without slowing this one down.
  after(() => syncShipmentsIfStale());
  const sp = await searchParams;
  // "awaiting" is not a status of its own: new card orders that are not paid yet. They are left out of "Нови".
  const status = (["awaiting", ...ORDER_STATUSES] as const).find((s) => s === sp.status);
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
  // "Готови за взимане": the ones waiting longest first.
  const gotovi = sp.gotovi === "1";
  const search = and(searchText, withGoods, fb ? and(openFbOrder, SUPPLY_FILTERS[fb].where) : undefined, gotovi ? READY_FOR_PICKUP : undefined);

  const [list, counts, flags, supplyCounts, goodsChoices, [readyRow]] = await Promise.all([
    db
      .select()
      .from(orders)
      .where(and(search, statusWhere))
      .orderBy(gotovi ? asc(READY_SINCE) : desc(orders.createdAt))
      .limit(200),
    // The tab counts follow the search, so they say how many matches each status has.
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
          .where(and(searchText, withGoods, openFbOrder, SUPPLY_FILTERS[k].where));
        return [k, Number(row?.n ?? 0)] as const;
      }),
    ).then((rows) => Object.fromEntries(rows) as Record<SupplyFilter, number>),
    // The products in open orders from the group, for the product filter.
    db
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
      .where(and(searchText, withGoods, READY_FOR_PICKUP)),
  ]);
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
  const allLines = listedIds.length
    ? await db
        .select({ orderId: orderItems.orderId, name: orderItems.name, color: orderItems.color, qty: orderItems.qty, arrivedAt: orderItems.arrivedAt })
        .from(orderItems)
        .where(inArray(orderItems.orderId, listedIds))
        .orderBy(asc(orderItems.id))
    : [];
  const linesOf = new Map<number, typeof allLines>();
  for (const l of allLines) linesOf.set(l.orderId, [...(linesOf.get(l.orderId) ?? []), l]);
  const supplyOfOrder = new Map<number, ReturnType<typeof supplyCount>>();
  for (const o of list) if (o.source === "facebook") supplyOfOrder.set(o.id, supplyCount(linesOf.get(o.id) ?? []));

  // Since when an order waits in the shop for its customer (as READY_FOR_PICKUP and READY_SINCE say), or null.
  const now = pageTime();
  const readySince = (o: (typeof list)[number]) => {
    if (o.delivery !== "store" || !["new", "confirmed", "shipped"].includes(o.status) || o.trackingNumber) return null;
    const n = supplyOfOrder.get(o.id);
    const allHere = Boolean(n && n.total > 0 && n.arrived === n.total);
    if (!o.readyAt && o.status !== "shipped" && !allHere) return null;
    const lastCame = Math.max(0, ...(linesOf.get(o.id) ?? []).map((l) => l.arrivedAt?.getTime() ?? 0));
    return o.readyAt?.getTime() ?? (lastCame || o.createdAt.getTime());
  };

  const tab = (active: boolean) =>
    `inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-medium transition ${active ? "bg-ink text-cream" : "bg-paper shadow-soft hover:bg-lime"}`;
  const chip = (active: boolean) =>
    `inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full px-3.5 text-sm font-medium transition ${active ? "bg-forest text-cream" : "bg-paper shadow-soft hover:bg-lime"}`;
  const href = (change: { status?: string | null; fb?: string | null; stoka?: string | null; gotovi?: boolean }) => {
    const qs = new URLSearchParams();
    const s = change.status === undefined ? status : change.status;
    const f = change.fb === undefined ? fb : change.fb;
    const g = change.stoka === undefined ? stoka : change.stoka;
    const r = change.gotovi === undefined ? gotovi : change.gotovi;
    if (r) qs.set("gotovi", "1");
    if (s) qs.set("status", s);
    if (f) qs.set("fb", f);
    if (g) qs.set("stoka", g);
    if (q) qs.set("q", q);
    const str = qs.toString();
    return str ? `/admin/porachki?${str}` : "/admin/porachki";
  };

  return (
    <>
      <PageTitle title="Поръчки" />
      <form action="/admin/porachki" role="search" className="mb-4 flex max-w-2xl gap-2">
        {status && <input type="hidden" name="status" value={status} />}
        {fb && <input type="hidden" name="fb" value={fb} />}
        {stoka && <input type="hidden" name="stoka" value={stoka} />}
        {gotovi && <input type="hidden" name="gotovi" value="1" />}
        <label htmlFor="orders-q" className="sr-only">
          Търсене в поръчките
        </label>
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-ink-soft" aria-hidden />
          <input
            id="orders-q"
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Номер, име, телефон, имейл или град…"
            autoComplete="off"
            className="field h-11 bg-paper pl-11"
          />
        </div>
        <button type="submit" className={`${btn.primary} h-11 px-5`}>
          Търси
        </button>
        {q && (
          <Link href={`/admin/porachki${status ? `?status=${status}` : ""}`} className={`${btn.ghost} h-11 px-4`} aria-label="Изчисти търсенето">
            <X className="h-4 w-4" />
          </Link>
        )}
      </form>
      <ul className="no-scrollbar mb-3 flex gap-2 overflow-x-auto pb-1">
        <li>
          <Link
            href={href({ gotovi: !gotovi, status: null })}
            className={`inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition ${gotovi ? "bg-[#0f3d26] text-cream" : "bg-[#cdebd3] text-[#0f3d26] hover:bg-[#b5e0bf]"}`}
            title="Поръчките за взимане от магазина, които чакат клиента: най-дълго чакащите отгоре"
          >
            <PackageCheck className="h-4 w-4" aria-hidden />
            Готови за взимане <span className="opacity-70">{readyCount}</span>
          </Link>
        </li>
        <li>
          <Link href={href({ status: null, gotovi: false })} className={tab(!status && !gotovi)}>
            Всички <span className="opacity-60">{all}</span>
          </Link>
        </li>
        {ORDER_STATUSES.map((s) => (
          <Fragment key={s}>
            <li>
              <Link href={href({ status: s })} className={tab(status === s)}>
                {ORDER_STATUS_LABELS[s]} <span className="opacity-60">{countOf(s)}</span>
              </Link>
            </li>
            {s === "new" && (awaitingCount > 0 || status === "awaiting") && (
              <li>
                <Link href={href({ status: "awaiting" })} className={tab(status === "awaiting")} title="Избрали са плащане с карта, но още не са платили. Не ги изпращай.">
                  {orderStatusLabel("awaiting")} <span className="opacity-60">{awaitingCount}</span>
                </Link>
              </li>
            )}
          </Fragment>
        ))}
      </ul>

      {/* Orders from the Facebook group by where their goods are, and by product */}
      <div className="mb-5 rounded-2xl bg-[#e2ecfb]/60 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-1 text-sm font-semibold text-[#1b3f7a]">От Facebook:</span>
          {(Object.keys(SUPPLY_FILTERS) as SupplyFilter[]).map((k) => (
            <Link key={k} href={href({ fb: fb === k ? null : k })} className={chip(fb === k)}>
              {SUPPLY_FILTERS[k].label} <span className="opacity-60">{supplyCounts[k]}</span>
            </Link>
          ))}
          {(fb || stoka) && (
            <Link href={href({ fb: null, stoka: null })} className="inline-flex h-9 items-center gap-1 rounded-full px-3 text-sm text-ink-soft hover:bg-paper hover:text-ink">
              <X className="h-4 w-4" aria-hidden />
              Махни филтъра
            </Link>
          )}
        </div>
        <form action="/admin/porachki" className="mt-2 flex flex-wrap items-center gap-2">
          {status && <input type="hidden" name="status" value={status} />}
          {fb && <input type="hidden" name="fb" value={fb} />}
          {q && <input type="hidden" name="q" value={q} />}
          <label htmlFor="orders-goods" className="px-1 text-sm text-ink-soft">
            Продукт
          </label>
          <select id="orders-goods" name="stoka" defaultValue={stoka} className="field h-9 w-auto min-w-0 max-w-full flex-1 bg-paper py-0 sm:max-w-md">
            <option value="">всички продукти</option>
            {stoka && !goodsLabel && <option value={stoka}>избраният продукт</option>}
            {choices.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
          <button type="submit" className={`${btn.sm} h-9`}>
            Покажи
          </button>
        </form>
      </div>

      {list.length > 0 && <BulkStatusBar />}
      <Panel>
        {list.length === 0 ? (
          <p className="px-5 py-14 text-center text-ink-soft">
            {gotovi && !q && !fb && !stoka
              ? "Няма поръчки, които чакат клиента в магазина."
              : q
                ? `Няма поръчки за „${q}“${status || fb || stoka || gotovi ? " с тези филтри" : ""}.`
                : fb || stoka || gotovi
                  ? `Няма поръчки с тези филтри${goodsLabel ? ` (${goodsLabel})` : ""}.`
                  : "Няма поръчки с този статус."}
          </p>
        ) : (
          <>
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
              Избери всички
            </label>
            <ul className="divide-y divide-line md:hidden">
              {list.map((o) => {
                const since = readySince(o);
                const level = since != null ? waitLevel(now - since) : null;
                return (
                  <li key={o.id} className={`px-4 py-4 ${level?.row ?? ""}`}>
                    <div className="flex items-start gap-3">
                      <input type="checkbox" form={BULK_FORM} name="ids" value={o.id} aria-label={`Избери ${o.number}`} className="mt-0.5 h-5 w-5 shrink-0 accent-[#2e2320]" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            {/* The customer's name leads: that is how the admin knows the order. */}
                            <p className="break-words">
                              <Link href={`/admin/porachki/${o.id}`} className="font-semibold hover:text-forest">
                                {o.name.trim() || o.number}
                              </Link>
                              {findFlag(flags, { userId: o.userId, email: o.email, phone: o.phone }) && <FlagBadge className="ml-2 align-middle" />}
                            </p>
                            {o.phone && <p className="text-xs text-ink-soft">{o.phone}</p>}
                          </div>
                          <p className="shrink-0 font-semibold tabular-nums">{formatPrice(o.total)}</p>
                        </div>
                        <p className="mt-1.5 text-xs text-ink-soft">
                          {o.number} · {formatDate(o.createdAt)}
                          {o.source === "facebook" && <span className="ml-1.5 rounded bg-[#e2ecfb] px-1.5 py-0.5 text-[0.65rem] font-bold text-[#1b3f7a]">Facebook</span>}
                        </p>
                        <div className="mt-2 text-sm">
                          <OrderProducts lines={linesOf.get(o.id) ?? []} fromGroup={o.source === "facebook"} />
                        </div>
                        <p className="mt-2 text-xs text-ink-soft">
                          {DELIVERY_METHODS.find((d) => d.id === o.delivery)?.label ?? o.delivery}
                          {o.city && ` · ${o.city}`}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                          <OrderStatusBits order={o} supply={supplyOfOrder.get(o.id)} />
                          {since != null && level && <WaitingPill since={since} now={now} level={level} />}
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* On a computer: the table. */}
            <div className="hidden overflow-x-auto p-1 md:block">
            <table className="w-full min-w-[58rem] text-[0.95rem]">
              <thead>
                <tr>
                  <th className={`${th} w-10`}>
                    <SelectAllOrders />
                  </th>
                  <th className={th}>Клиент</th>
                  <th className={th}>Номер</th>
                  <th className={th}>Продукти</th>
                  <th className={th}>Доставка</th>
                  <th className={th}>Статус</th>
                  <th className={th}>Чака взимане</th>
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
                      <Link href={`/admin/porachki/${o.id}`} className="font-semibold hover:text-forest">
                        {o.name.trim() || o.number}
                      </Link>
                      {findFlag(flags, { userId: o.userId, email: o.email, phone: o.phone }) && <FlagBadge className="ml-2 align-middle" />}
                      <p className="text-xs text-ink-soft">{o.phone}</p>
                    </td>
                    <td className={td}>
                      {o.number}
                      <p className="text-xs text-ink-soft">
                        {formatDate(o.createdAt)}
                        {o.source === "facebook" && <span className="ml-1.5 rounded bg-[#e2ecfb] px-1.5 py-0.5 text-[0.65rem] font-bold text-[#1b3f7a]">Facebook</span>}
                      </p>
                    </td>
                    <td className={`${td} max-w-[18rem] text-sm`}>
                      <OrderProducts lines={lines} fromGroup={o.source === "facebook"} />
                    </td>
                    <td className={td}>
                      {DELIVERY_METHODS.find((d) => d.id === o.delivery)?.label ?? o.delivery}
                      <p className="text-xs text-ink-soft">{o.city}</p>
                    </td>
                    <td className={td}>
                      <OrderStatusBits order={o} supply={supplyOfOrder.get(o.id)} />
                    </td>
                    <td className={td}>{since != null && level ? <WaitingPill since={since} now={now} level={level} /> : <span className="text-ink-soft">—</span>}</td>
                    <td className={`${td} text-right font-semibold tabular-nums`}>{formatPrice(o.total)}</td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          </>
        )}
      </Panel>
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
