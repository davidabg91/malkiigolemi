import { and, desc, eq, inArray, like, or, sql, type SQL } from "drizzle-orm";
import { Check, Search, X } from "lucide-react";
import { setOrderCollected } from "@/actions/admin";
import type { Metadata } from "next";
import { after } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import { AdminSkeleton, PageTitle, Panel, td, th } from "@/components/admin/bits";
import { BULK_FORM, BulkStatusBar, SelectAllOrders } from "@/components/admin/BulkStatus";
import { FlagBadge } from "@/components/admin/Flag";
import { StatusPill } from "@/components/StatusPill";
import { btn } from "@/components/ui";
import { db } from "@/db";
import { fillOrderSearchKeys } from "@/db/order-search";
import { ORDER_STATUSES, orderItems, orders, type OrderStatus } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { findFlag, getFlagIndex } from "@/lib/flags";
import { formatDate, formatPrice } from "@/lib/format";
import { DELIVERY_METHODS, ORDER_STATUS_LABELS } from "@/lib/site";
import { syncShipmentsIfStale } from "@/lib/shipments";
import { nameQueryParts } from "@/lib/name-key";
import { searchVariants } from "@/lib/translit";
import { goodsKey, goodsOfLine, lineIsGoods, openFbOrder, parseGoodsKey, supplyCount } from "@/lib/fb-supply";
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
const WAITING = linesWhere("i.arrived_at is null and i.supplier_order_id is null");
const ORDERED = linesWhere("i.arrived_at is null and i.supplier_order_id is not null");
const ARRIVED = linesWhere("i.arrived_at is not null");

/** Orders from the Facebook group by where their goods are (lib/fb-supply.ts). */
const SUPPLY_FILTERS = {
  waiting: { label: "Чакат поръчка от доставчика", where: sql`${WAITING} > 0` },
  ordered: { label: "Има поръчано, на път", where: sql`${ORDERED} > 0` },
  partial: { label: "Пристигнали частично", where: sql`${ARRIVED} > 0 and ${WAITING} + ${ORDERED} > 0` },
  arrived: { label: "Всичко е в магазина", where: sql`${ARRIVED} > 0 and ${WAITING} + ${ORDERED} = 0` },
} as const;
type SupplyFilter = keyof typeof SUPPLY_FILTERS;

async function AdminOrders({ searchParams }: Pick<PageProps<"/admin/porachki">, "searchParams">) {
  await requireAdmin();
  // Bring Econt shipments up to date for the next look, without slowing this one down.
  after(() => syncShipmentsIfStale());
  const sp = await searchParams;
  const status = ORDER_STATUSES.find((s) => s === sp.status) as OrderStatus | undefined;
  const q = (typeof sp.q === "string" ? sp.q : "").trim().slice(0, 80);
  const searchText = searchWhere(q);
  // Orders new or renamed since the last search get their search key first.
  if (searchText) await fillOrderSearchKeys(db);
  // Orders from the group by where their goods are, and by one product (and colour) in them.
  const fb = (Object.keys(SUPPLY_FILTERS) as SupplyFilter[]).find((k) => k === sp.fb);
  const stoka = typeof sp.stoka === "string" ? sp.stoka : "";
  const goods = stoka ? parseGoodsKey(stoka) : null;
  const withGoods = goods ? sql`exists (select 1 from ${orderItems} where ${orderItems.orderId} = ${orders.id} and ${lineIsGoods(goods)})` : undefined;
  const search = and(searchText, withGoods, fb ? and(openFbOrder, SUPPLY_FILTERS[fb].where) : undefined);

  const [list, counts, flags, supplyCounts, goodsChoices] = await Promise.all([
    db
      .select()
      .from(orders)
      .where(and(search, status ? eq(orders.status, status) : undefined))
      .orderBy(desc(orders.createdAt))
      .limit(200),
    // The tab counts follow the search, so they say how many matches each status has.
    db.select({ status: orders.status, n: sql<number>`count(*)` }).from(orders).where(search).groupBy(orders.status),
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
  ]);
  const countOf = (s: string) => counts.find((c) => c.status === s)?.n ?? 0;
  const all = counts.reduce((sum, c) => sum + c.n, 0);
  const choices = goodsChoices
    .map((g) => ({ key: goodsKey(goodsOfLine(g)), label: `${lineName(g.name, g.color)} · ${g.pieces} бр` }))
    .sort((a, b) => a.label.localeCompare(b.label, "bg"));
  const goodsLabel = choices.find((c) => c.key === stoka)?.label.replace(/ · \d+ бр$/, "");

  // Where the goods of each listed order from the group are.
  const listedFb = list.filter((o) => o.source === "facebook").map((o) => o.id);
  const supplyLines = listedFb.length
    ? await db.select({ orderId: orderItems.orderId, arrivedAt: orderItems.arrivedAt, supplierOrderId: orderItems.supplierOrderId, qty: orderItems.qty }).from(orderItems).where(inArray(orderItems.orderId, listedFb))
    : [];
  const supplyOfOrder = new Map<number, ReturnType<typeof supplyCount>>();
  for (const id of listedFb) supplyOfOrder.set(id, supplyCount(supplyLines.filter((l) => l.orderId === id)));

  const tab = (active: boolean) =>
    `inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-medium transition ${active ? "bg-ink text-cream" : "bg-paper shadow-soft hover:bg-lime"}`;
  const chip = (active: boolean) =>
    `inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full px-3.5 text-sm font-medium transition ${active ? "bg-forest text-cream" : "bg-paper shadow-soft hover:bg-lime"}`;
  const href = (change: { status?: string | null; fb?: string | null; stoka?: string | null }) => {
    const qs = new URLSearchParams();
    const s = change.status === undefined ? status : change.status;
    const f = change.fb === undefined ? fb : change.fb;
    const g = change.stoka === undefined ? stoka : change.stoka;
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
          <Link href={href({ status: null })} className={tab(!status)}>
            Всички <span className="opacity-60">{all}</span>
          </Link>
        </li>
        {ORDER_STATUSES.map((s) => (
          <li key={s}>
            <Link href={href({ status: s })} className={tab(status === s)}>
              {ORDER_STATUS_LABELS[s]} <span className="opacity-60">{countOf(s)}</span>
            </Link>
          </li>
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
            {q ? `Няма поръчки за „${q}“${status || fb || stoka ? " с тези филтри" : ""}.` : fb || stoka ? `Няма поръчки с тези филтри${goodsLabel ? ` (${goodsLabel})` : ""}.` : "Няма поръчки с този статус."}
          </p>
        ) : (
          <div className="overflow-x-auto p-1">
            <table className="w-full min-w-[46rem] text-[0.95rem]">
              <thead>
                <tr>
                  <th className={`${th} w-10`}>
                    <SelectAllOrders />
                  </th>
                  <th className={th}>Номер</th>
                  <th className={th}>Клиент</th>
                  <th className={th}>Доставка</th>
                  <th className={th}>Статус</th>
                  <th className={`${th} text-right`}>Сума</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {list.map((o) => (
                  <tr key={o.id} className="transition hover:bg-sand/60">
                    <td className={td}>
                      <input type="checkbox" form={BULK_FORM} name="ids" value={o.id} aria-label={`Избери ${o.number}`} className="h-5 w-5 accent-[#33484b]" />
                    </td>
                    <td className={td}>
                      <Link href={`/admin/porachki/${o.id}`} className="font-semibold hover:text-forest">
                        {o.number}
                      </Link>
                      <p className="text-xs text-ink-soft">
                        {formatDate(o.createdAt)}
                        {o.source === "facebook" && <span className="ml-1.5 rounded bg-[#e2ecfb] px-1.5 py-0.5 text-[0.65rem] font-bold text-[#1b3f7a]">Facebook</span>}
                      </p>
                    </td>
                    <td className={td}>
                      {o.name}
                      {findFlag(flags, { userId: o.userId, email: o.email, phone: o.phone }) && <FlagBadge className="ml-2 align-middle" />}
                      <p className="text-xs text-ink-soft">{o.phone}</p>
                    </td>
                    <td className={td}>
                      {DELIVERY_METHODS.find((d) => d.id === o.delivery)?.label ?? o.delivery}
                      <p className="text-xs text-ink-soft">{o.city}</p>
                    </td>
                    <td className={td}>
                      <StatusPill status={o.status} delivery={o.delivery} />
                      {o.readyAt && (o.status === "new" || o.status === "confirmed") && <p className="mt-1 text-[11px] font-semibold text-[#0f3d26]">готова за взимане</p>}
                      {(() => {
                        // Where the goods of an open order from the group are.
                        const n = supplyOfOrder.get(o.id);
                        if (!n || o.readyAt || n.total === 0 || (o.status !== "new" && o.status !== "confirmed") || o.trackingNumber) return null;
                        const text =
                          n.arrived === n.total
                            ? "всичко е в магазина"
                            : n.arrived > 0
                              ? `в магазина ${n.arrived} от ${n.total} бр`
                              : n.waiting === 0
                                ? "поръчано, на път"
                                : n.ordered > 0
                                  ? `${n.waiting} бр чакат поръчка`
                                  : "чака поръчка";
                        const tone = n.arrived === n.total ? "text-[#0f3d26]" : n.arrived > 0 ? "text-[#7a4b00]" : "text-ink-soft";
                        return <p className={`mt-1 text-[11px] font-semibold ${tone}`}>{text}</p>;
                      })()}
                      {o.status === "cancelled" && o.note?.includes("Отказана от клиента") && (
                        <p className="mt-1 text-[11px] font-semibold text-red-700">от клиента</p>
                      )}
                      {/* Waiting in the shop: one click when the customer takes it. */}
                      {o.delivery === "store" && ((o.readyAt && (o.status === "new" || o.status === "confirmed")) || o.status === "shipped") && (
                        <form action={setOrderCollected.bind(null, o.id)} className="mt-1.5">
                          <button
                            type="submit"
                            className="inline-flex h-8 items-center gap-1 rounded-full bg-forest px-3 text-xs font-semibold text-cream transition hover:opacity-90"
                            title="Клиентът взе поръчката: статусът става „Взета“"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden />
                            Взета
                          </button>
                        </form>
                      )}
                    </td>
                    <td className={`${td} text-right font-semibold tabular-nums`}>{formatPrice(o.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
