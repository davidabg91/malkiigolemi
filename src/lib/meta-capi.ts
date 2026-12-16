import "server-only";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { adContentId, CONSENT_COOKIE, META_PIXEL_ID, purchaseEventId } from "./consent";
import { site } from "./site";

/**
 * Meta's Conversions API: the shop's server tells Meta about a purchase itself, so it is counted even where the
 * browser's pixel is blocked (ad blockers, Safari). Only for customers who allowed advertising cookies, and only
 * when NEXT_PUBLIC_META_PIXEL_ID and META_CAPI_TOKEN (Events Manager → Settings → Conversions API) are set.
 * The browser sends the same purchase with the same event id, and Meta keeps one of the two.
 */
const GRAPH = "https://graph.facebook.com/v24.0";

/** What the browser told us at checkout, kept on the order (orders.ad_consent). */
type AdSignals = { fbp?: string; fbc?: string; ip?: string; ua?: string };

export const capiConfigured = () => Boolean(META_PIXEL_ID && process.env.META_CAPI_TOKEN);

/** At checkout: the visitor's pixel cookies, address and browser, or null when they did not allow advertising cookies. */
export async function adSignals(): Promise<string | null> {
  if (!META_PIXEL_ID) return null;
  const [jar, h] = await Promise.all([cookies(), headers()]);
  if (jar.get(CONSENT_COOKIE)?.value !== "1") return null;
  const signals: AdSignals = {
    fbp: jar.get("_fbp")?.value,
    fbc: jar.get("_fbc")?.value,
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || undefined,
    ua: h.get("user-agent") ?? undefined,
  };
  return JSON.stringify(signals);
}

const sha = (v: string) => createHash("sha256").update(v).digest("hex");
const norm = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();

/** Bulgarian numbers as Meta wants them: digits with the country code, "0877…" → "359877…". */
function phoneDigits(phone: string) {
  let d = phone.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  else if (d.startsWith("0")) d = `359${d.slice(1)}`;
  return d;
}

/** Reports a site order as a purchase. Cash orders when placed, card orders once paid. Never throws. */
export async function sendPurchase(orderId: number) {
  if (!capiConfigured()) return;
  try {
    const order = await db.query.orders.findFirst({ where: eq(orders.id, orderId), with: { items: true } });
    if (!order?.adConsent || order.source !== "site") return;
    const s = JSON.parse(order.adConsent) as AdSignals;
    const [first, ...rest] = order.name.trim().split(/\s+/);
    const last = rest.at(-1);
    const phone = phoneDigits(order.phone);

    const user_data: Record<string, unknown> = {
      em: order.email ? [sha(norm(order.email))] : undefined,
      ph: phone ? [sha(phone)] : undefined,
      fn: first ? [sha(norm(first))] : undefined,
      ln: last ? [sha(norm(last))] : undefined,
      ct: order.city ? [sha(norm(order.city).replace(/\s+/g, ""))] : undefined,
      country: [sha("bg")],
      external_id: order.userId ? [sha(String(order.userId))] : undefined,
      client_ip_address: s.ip,
      client_user_agent: s.ua,
      fbp: s.fbp,
      fbc: s.fbc,
    };
    const event = {
      event_name: "Purchase",
      event_time: Math.floor(Date.now() / 1000),
      event_id: purchaseEventId(order.number),
      action_source: "website",
      event_source_url: `${site.url}/porachka/${order.number}`,
      user_data,
      custom_data: {
        currency: "EUR",
        value: order.total / 100,
        order_id: order.number,
        content_type: "product",
        content_ids: [...new Set(order.items.map(adContentId))],
        contents: order.items.map((i) => ({ id: adContentId(i), quantity: i.qty, item_price: i.price / 100 })),
        num_items: order.items.reduce((n, i) => n + i.qty, 0),
      },
    };
    const testCode = process.env.META_CAPI_TEST_CODE?.trim();
    const res = await fetch(`${GRAPH}/${META_PIXEL_ID}/events?access_token=${encodeURIComponent(process.env.META_CAPI_TOKEN!)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: [event], ...(testCode ? { test_event_code: testCode } : {}) }),
    });
    if (!res.ok) console.error("Meta CAPI purchase failed", order.number, res.status, await res.text().catch(() => ""));
  } catch (e) {
    console.error("Meta CAPI purchase failed", orderId, e);
  }
}
