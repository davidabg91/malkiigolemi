import "server-only";
import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { createHmac } from "node:crypto";
import { z } from "zod";
import { db } from "@/db";
import { categories, events, orderItems, orders, products } from "@/db/schema";

const sofia = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Sofia", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false });

function sofiaNow(date = new Date()) {
  const p = Object.fromEntries(sofia.formatToParts(date).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) % 24 };
}

const BOTS = /bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|facebookexternalhit|curl|wget|python|scrapy/i;

/**
 * A visitor's id for today: a keyed hash of the day, IP address and browser. It changes every day and
 * cannot be turned back into either, so no cookie is needed. Null for bots.
 */
export function visitorOf(headers: Headers): string | null {
  const ua = headers.get("user-agent") ?? "";
  if (!ua || BOTS.test(ua)) return null;
  const ip = headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || "unknown";
  return createHmac("sha256", process.env.SESSION_SECRET ?? "dev")
    .update(`${sofiaNow().day}|${ip}|${ua}`)
    .digest("hex")
    .slice(0, 16);
}

/** What kind of page a path is; the statistics group by this. */
export function pageKind(path: string) {
  if (path === "/") return "home";
  const first = path.split("/")[1];
  const kinds: Record<string, string> = {
    produkt: "product",
    kategoria: "category",
    marka: "brand",
    tarsene: "search",
    kolichka: "cart",
    porachka: path === "/porachka" ? "checkout" : "order",
    produkti: "listing",
    novi: "listing",
    promo: "listing",
    nalichni: "listing",
    "nai-tarseni": "listing",
    "bezplatna-dostavka": "listing",
    "do-5-evro": "listing",
    lyubimi: "wishlist",
    profil: "account",
    vhod: "account",
    registratsiya: "account",
  };
  return kinds[first] ?? "info";
}

const batch = z.object({
  d: z.enum(["mobile", "desktop"]),
  e: z
    .array(
      z.object({
        t: z.enum(["view", "time", "click", "cart_add"]),
        p: z.string().startsWith("/").max(200),
        l: z.string().max(80).optional(),
        id: z.number().int().positive().optional(),
        v: z.number().int().min(0).max(1800).optional(),
        r: z.string().max(60).optional(),
      }),
    )
    .min(1)
    .max(40),
});

/** Stores one batch from the browser. Returns false for anything malformed. */
export async function recordBatch(visitor: string, raw: unknown) {
  const parsed = batch.safeParse(raw);
  if (!parsed.success) return false;
  const { day, hour } = sofiaNow();
  await db.insert(events).values(
    parsed.data.e
      .filter((e) => !e.p.startsWith("/admin") && !e.p.startsWith("/api"))
      .map((e) => ({
        day,
        hour,
        visitor,
        type: e.t,
        // The statistics are anonymous: which order's page it was stays out of them, and so does whose letter.
        path: e.p.replace(/^\/(porachka|otpisvane)\/.+/, "/$1/…"),
        kind: pageKind(e.p),
        label: e.l?.trim() || null,
        productId: e.t === "cart_add" ? (e.id ?? null) : null,
        value: e.t === "time" ? (e.v ?? null) : null,
        source: e.t === "view" ? (e.r?.trim().toLowerCase() || null) : null,
        device: parsed.data.d,
      })),
  );
  // The product's own counter, which the admins see as an eye on the product. Unlike the rows above it
  // is never deleted, so it is the number of views since the shop started counting.
  const opened = new Map<string, number>();
  for (const e of parsed.data.e) {
    const slug = e.t === "view" ? /^\/produkt\/([^/]+)\/?$/.exec(e.p)?.[1] : undefined;
    if (slug) opened.set(slug, (opened.get(slug) ?? 0) + 1);
  }
  for (const [slug, times] of opened) {
    await db
      .update(products)
      .set({ views: sql`${products.views} + ${times}` })
      .where(eq(products.slug, slug));
  }
  return true;
}

/** An order placed in the shop, so the funnel can end in "поръчаха". */
export async function recordOrder(visitor: string, total: number) {
  const { day, hour } = sofiaNow();
  await db.insert(events).values({ day, hour, visitor, type: "order", path: "/porachka", kind: "checkout", value: total }).catch(() => {});
}

/** Statistics older than this are deleted (see the daily cron). */
export const KEEP_DAYS = 90;

export async function pruneEvents() {
  const cutoff = sofiaNow(new Date(Date.now() - KEEP_DAYS * 86_400_000)).day;
  await db.delete(events).where(lt(events.day, cutoff));
}

export const VISIT_PERIODS = [
  { id: "1", label: "Днес", days: 1 },
  { id: "7", label: "7 дни", days: 7 },
  { id: "30", label: "30 дни", days: 30 },
  { id: "90", label: "90 дни", days: 90 },
] as const;
export type VisitPeriodId = (typeof VISIT_PERIODS)[number]["id"];

const MONTHS = ["яну", "фев", "мар", "апр", "май", "юни", "юли", "авг", "сеп", "окт", "ное", "дек"];
const dayLabel = (key: string) => `${Number(key.slice(8, 10))} ${MONTHS[Number(key.slice(5, 7)) - 1]}`;

const KIND_LABELS: Record<string, string> = {
  home: "Начална страница",
  product: "Страници на продукти",
  category: "Категории",
  brand: "Марки",
  search: "Търсене",
  cart: "Количка",
  checkout: "Завършване на поръчка",
  order: "Потвърдена поръчка",
  listing: "Всички / нови / промоции",
  wishlist: "Любими",
  account: "Профил и вход",
  info: "Информационни страници",
};

const n = sql<number>`count(*)`;
const visitors = sql<number>`count(distinct ${events.visitor})`;
/** What was searched for, on the views of the search page; null for every other event. */
const searched = sql<string | null>`case when ${events.type} = 'view' and ${events.kind} = 'search' then ${events.label} end`;

/** Adds up the numbers given for each key. */
function countBy<K>(pairs: [K, number][]) {
  const out = new Map<K, number>();
  for (const [key, by] of pairs) out.set(key, (out.get(key) ?? 0) + by);
  return out;
}

/** The same, the biggest first and equal ones by name. */
const ranked = (pairs: [string, number][]) => [...countBy(pairs)].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));

export async function getVisitStats(periodId: VisitPeriodId) {
  const period = VISIT_PERIODS.find((p) => p.id === periodId) ?? VISIT_PERIODS[1];
  const today = sofiaNow().day;
  const days = Array.from({ length: period.days }, (_, i) => sofiaNow(new Date(Date.now() - (period.days - 1 - i) * 86_400_000)).day);
  const from = days[0];
  const prevFrom = sofiaNow(new Date(Date.now() - (period.days * 2 - 1) * 86_400_000)).day;
  const inPeriod = gte(events.day, from);
  const of = (type: (typeof events.type.enumValues)[number]) => and(inPeriod, eq(events.type, type));

  // Every query here reads all its rows from the database, which counts them against a monthly limit. So the numbers
  // come from a few passes over the period and are put together below, instead of one pass for each number.
  const [perVisitor, tally, prevTotals, pageViews, cartAdds, clicks, live] = await Promise.all([
    // One row per visitor (their id changes every day): what they did, and how far down the path to an order they got.
    db
      .select({
        day: events.day,
        visitor: events.visitor,
        views: sql<number>`sum(case when ${events.type} = 'view' then 1 else 0 end)`,
        /** The kinds of page they opened and their device, comma-separated; null without a view. */
        kinds: sql<string | null>`group_concat(distinct case when ${events.type} = 'view' then ${events.kind} end)`,
        devices: sql<string | null>`group_concat(distinct case when ${events.type} = 'view' then coalesce(${events.device}, 'desktop') end)`,
        timed: sql<number>`sum(case when ${events.type} = 'time' then 1 else 0 end)`,
        /** The seconds their pages were on screen; null when none was measured. */
        seconds: sql<number | null>`sum(case when ${events.type} = 'time' then ${events.value} end)`,
        product: sql<number>`max(case when ${events.type} = 'view' and ${events.kind} = 'product' then 1 else 0 end)`,
        cart: sql<number>`max(case when ${events.type} = 'cart_add' then 1 else 0 end)`,
        checkout: sql<number>`max(case when ${events.type} = 'view' and ${events.kind} = 'checkout' then 1 else 0 end)`,
        order: sql<number>`max(case when ${events.type} = 'order' then 1 else 0 end)`,
        orderValue: sql<number>`coalesce(sum(case when ${events.type} = 'order' then ${events.value} end), 0)`,
      })
      .from(events)
      .where(inPeriod)
      .groupBy(events.day, events.visitor),
    // Everything that is only counted, not told apart by visitor.
    db
      .select({ type: events.type, kind: events.kind, hour: events.hour, source: events.source, search: searched, n, seconds: sql<number | null>`sum(${events.value})` })
      .from(events)
      .where(and(inPeriod, inArray(events.type, ["view", "time"])))
      .groupBy(events.type, events.kind, events.hour, events.source, searched),
    db.select({ visitors }).from(events).where(and(gte(events.day, prevFrom), lt(events.day, from))),
    // The pages of products and categories, matched to them below: a join on the address has no index to use,
    // so it would read all the views again for every product.
    db
      .select({ path: events.path, n, visitors })
      .from(events)
      .where(and(of("view"), inArray(events.kind, ["product", "category"])))
      .groupBy(events.path),
    db
      .select({ id: products.id, name: products.name, unit: products.unit, n, visitors })
      .from(events)
      .innerJoin(products, eq(events.productId, products.id))
      .where(of("cart_add"))
      .groupBy(products.id),
    db.select({ label: events.label, n, visitors }).from(events).where(of("click")).groupBy(events.label).orderBy(sql`count(*) desc`).limit(15),
    db
      .select({ visitors })
      .from(events)
      .where(and(eq(events.day, today), gte(events.createdAt, new Date(Date.now() - 5 * 60_000)))),
  ]);
  const sum = (of: number[]) => of.reduce((a, b) => a + b, 0);
  const viewed = tally.filter((t) => t.type === "view");
  const kindVisitors = countBy(perVisitor.flatMap((v) => v.kinds?.split(",") ?? []).map((kind) => [kind, 1]));
  // A visit is a visitor whose time was measured.
  const visits = perVisitor.filter((v) => Number(v.timed) > 0);

  // Units sold per product in the same days, to set next to "added to the cart".
  const addedIds = cartAdds.map((c) => c.id);
  const sold = addedIds.length
    ? await db
        .select({ id: orderItems.productId, qty: sql<number>`sum(${orderItems.qty})` })
        .from(orderItems)
        .innerJoin(orders, eq(orders.id, orderItems.orderId))
        .where(and(inArray(orderItems.productId, addedIds), gte(orders.createdAt, new Date(Date.now() - period.days * 86_400_000)), sql`${orders.status} != 'cancelled'`))
        .groupBy(orderItems.productId)
    : [];
  const soldOf = new Map(sold.map((s) => [s.id, Number(s.qty)]));

  // How much goes into one order from the site (not the ones gathered from the Facebook group): whether the products
  // offered in the cart and under a product make people take more.
  const [basket] = await db
    .select({ orders: sql<number>`count(distinct ${orders.id})`, units: sql<number>`coalesce(sum(${orderItems.qty}), 0)` })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(eq(orders.source, "site"), gte(orders.createdAt, new Date(Date.now() - period.days * 86_400_000)), sql`${orders.status} not in ('cancelled', 'merged')`));

  const dayViews = countBy(perVisitor.map((v) => [v.day, Number(v.views)]));
  const dayVisitors = countBy(perVisitor.map((v) => [v.day, 1]));
  const series = days.map((key) => ({ key, label: dayLabel(key), visitors: dayVisitors.get(key) ?? 0, views: dayViews.get(key) ?? 0 }));
  const hourViews = countBy(viewed.map((t) => [t.hour, Number(t.n)]));
  const hours = Array.from({ length: 24 }, (_, h) => ({ hour: h, views: hourViews.get(h) ?? 0 }));

  // Categories: their own pages plus the pages of their products, rolled up to the top-level category.
  const [cats, allProducts] = await Promise.all([
    db.select({ id: categories.id, name: categories.name, parentId: categories.parentId, slug: categories.slug }).from(categories),
    db.select({ id: products.id, slug: products.slug, name: products.name, unit: products.unit, categoryId: products.categoryId }).from(products),
  ]);
  const viewsOf = new Map(pageViews.map((p) => [p.path, { n: Number(p.n), visitors: Number(p.visitors) }]));
  const productViews = allProducts.flatMap(({ slug, ...p }) => {
    const seen = viewsOf.get(`/produkt/${slug}`);
    return seen ? [{ ...p, ...seen }] : [];
  });
  const catOf = new Map(cats.map((c) => [c.id, c]));
  const rootOf = (id: number | null) => {
    let c = id == null ? undefined : catOf.get(id);
    while (c?.parentId != null && catOf.get(c.parentId)) c = catOf.get(c.parentId);
    return c;
  };
  const catViews = new Map<number, { name: string; slug: string; pages: number; products: number }>();
  const bump = (id: number | null, field: "pages" | "products", by: number) => {
    const root = rootOf(id);
    if (!root) return;
    const row = catViews.get(root.id) ?? { name: root.name, slug: root.slug, pages: 0, products: 0 };
    row[field] += by;
    catViews.set(root.id, row);
  };
  for (const c of cats) {
    const seen = viewsOf.get(`/kategoria/${c.slug}`);
    if (seen) bump(c.id, "pages", seen.n);
  }
  for (const p of productViews) bump(p.categoryId, "products", p.n);

  const addsOf = new Map(cartAdds.map((c) => [c.id, Number(c.n)]));
  const funnel = {
    visitors: perVisitor.length,
    product: perVisitor.filter((r) => r.product).length,
    cart: perVisitor.filter((r) => r.cart).length,
    checkout: perVisitor.filter((r) => r.cart && r.checkout).length,
    order: perVisitor.filter((r) => r.order).length,
    /** Put something in the cart and left without ordering. */
    abandoned: perVisitor.filter((r) => r.cart && !r.order).length,
  };
  const views = sum(viewed.map((t) => Number(t.n)));
  const timed = tally.filter((t) => t.type === "time");
  const timedPages = countBy(timed.map((t) => [t.kind, Number(t.n)]));
  const timedSeconds = countBy(timed.map((t) => [t.kind, Number(t.seconds)]));

  return {
    period,
    hasData: views > 0,
    live: Number(live[0]?.visitors ?? 0),
    kpis: {
      visitors: perVisitor.length,
      prevVisitors: period.days === 90 ? null : Number(prevTotals[0]?.visitors ?? 0),
      views,
      perDay: perVisitor.length / period.days,
      avgSeconds: visits.length ? sum(visits.map((v) => Number(v.seconds))) / visits.length : 0,
      /** Share of visits that left within 10 seconds. */
      bounce: visits.length ? visits.filter((v) => v.seconds != null && Number(v.seconds) < 10).length / visits.length : 0,
      orderValue: sum(perVisitor.map((v) => Number(v.orderValue))),
      /** Products (pieces) in an order from the site, on average; 0 without orders. */
      perOrder: Number(basket?.orders) ? Number(basket.units) / Number(basket.orders) : 0,
    },
    series,
    hours,
    kinds: ranked(viewed.map((t) => [t.kind, Number(t.n)])).map(([kind, value]) => ({ key: kind, label: KIND_LABELS[kind] ?? kind, value, visitors: kindVisitors.get(kind) ?? 0 })),
    timeByKind: [...timedPages]
      .map(([kind, pages]) => ({ key: kind, label: KIND_LABELS[kind] ?? kind, value: Math.round((timedSeconds.get(kind) ?? 0) / pages) }))
      .sort((a, b) => b.value - a.value || (a.key < b.key ? -1 : 1)),
    products: productViews
      .map((p) => ({ id: p.id, name: `${p.name} ${p.unit}`.trim(), views: p.n, visitors: p.visitors, adds: addsOf.get(p.id) ?? 0 }))
      .sort((a, b) => b.views - a.views)
      .slice(0, 15),
    categories: [...catViews.entries()]
      .map(([id, c]) => ({ id, name: c.name, slug: c.slug, value: c.pages + c.products, pages: c.pages, products: c.products }))
      .sort((a, b) => b.value - a.value),
    cartAdds: cartAdds
      .map((c) => ({ id: c.id, name: `${c.name} ${c.unit}`.trim(), adds: Number(c.n), visitors: Number(c.visitors), sold: soldOf.get(c.id) ?? 0 }))
      .sort((a, b) => b.adds - a.adds)
      .slice(0, 12),
    clicks: clicks.map((c) => ({ label: c.label ?? "—", value: Number(c.n), visitors: Number(c.visitors) })),
    searches: ranked(viewed.flatMap((t) => (t.search != null ? [[t.search, Number(t.n)]] : [])))
      .slice(0, 12)
      .map(([label, value]) => ({ label, value })),
    sources: ranked(viewed.flatMap((t) => (t.source != null ? [[t.source, Number(t.n)]] : [])))
      .slice(0, 8)
      .map(([source, value]) => ({ label: source === "pismo" ? "седмичното писмо" : source, value })),
    devices: [...countBy(perVisitor.flatMap((v) => v.devices?.split(",") ?? []).map((device) => [device, 1]))]
      .map(([device, count]) => ({ device, visitors: count }))
      .sort((a, b) => (a.device < b.device ? -1 : 1)),
    funnel,
  };
}

export type VisitStats = Awaited<ReturnType<typeof getVisitStats>>;
