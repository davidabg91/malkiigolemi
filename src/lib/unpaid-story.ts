import "server-only";
import { and, asc, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { orderEvents, stripePayments, type Order } from "@/db/schema";
import { VISIT_KEEP_DAYS } from "./order-events";
import { PAY_DEADLINE_HOURS, PAY_WITHIN_MINUTES, stripe, stripeConfigured } from "./stripe";
import { failureText, NOT_FINISHED, parseDetails } from "./stripe-labels";
import { syncStripeIfStale, triesKnown } from "./stripe-ledger";

/**
 * What has happened with an order that waits for its card payment, for the admin: did the e-mail asking the customer to
 * finish it go out, did the customer come in after it, did they try to pay, and what comes next. Our own notes
 * (`order_events`) say the e-mail and the visits, Stripe says the payment pages and the payments that failed.
 */
export type StoryStep = {
  /** Null when the time is not known. */
  at: Date | null;
  kind: "order" | "mail" | "call" | "visit" | "pay" | "bad" | "unknown" | "next";
  text: string;
  /** How many times in a row; `at` is the last one. */
  times: number;
  /** The step is about the e-mail, which can be opened from here. */
  mail?: "sent" | "coming";
};

export type StoryFacts = {
  order: Pick<Order, "createdAt" | "status" | "note">;
  events: { type: (typeof orderEvents.type.enumValues)[number]; createdAt: Date }[];
  /**
   * The payment pages opened for the order; null when Stripe could not be asked. `last`: see createCheckout. `panel`:
   * inside the order's page, where one is used again and again; its openings are among the events.
   */
  pages: { at: Date; last: boolean; panel?: boolean }[] | null;
  /** Payments that did not go through, with the reason. */
  tries: { at: Date; why: string }[];
  /** The customer has pressed "Pay" and the bank waits for their confirmation, right now. */
  confirming?: boolean;
  /** Stripe was asked, and there was no attempt to pay besides `tries`. */
  noMoreTries?: boolean;
  now: Date;
};

const MINUTE = 60_000;
const VISITS = {
  visit: "Клиентът отвори поръчката си",
  visit_mail: "Клиентът влезе от линка в имейла",
  visit_stripe: "Клиентът се върна от плащането, без да плати",
};

export function buildStory({ order, events, pages, tries, confirming, noMoreTries, now }: StoryFacts): StoryStep[] {
  const placed = order.createdAt.getTime();
  const sorted = [...(pages ?? [])].sort((a, b) => a.at.getTime() - b.at.getTime());
  // The first page marked as last is opened by the site itself, right before the e-mail goes out (checkoutExpired).
  const mailPage = sorted.find((p) => p.last);
  // The page the customer was sent to when they ordered is part of ordering.
  const later = (at: Date) => at.getTime() - placed > 2 * MINUTE;
  const opened = sorted.filter((p) => p !== mailPage && !p.panel && later(p.at));

  const noted = events.find((e) => e.type === "mail_sent") ?? events.find((e) => e.type === "mail_failed");
  const failed = noted?.type === "mail_failed";
  // Orders from before the notes were kept: Stripe's word for it.
  const mailAt = noted?.createdAt ?? mailPage?.at ?? null;

  const one = (at: Date, kind: StoryStep["kind"], text: string, mail?: StoryStep["mail"]): StoryStep & { at: Date } => ({ at, kind, text, times: 1, ...(mail && { mail }) });
  const byCustomer = [
    ...events.flatMap((e) => (e.type in VISITS ? [one(e.createdAt, "visit", VISITS[e.type as keyof typeof VISITS])] : [])),
    ...opened.map((p) => one(p.at, "pay", "Клиентът отвори страницата за плащане с карта")),
    ...events.flatMap((e) => (e.type === "pay_open" && later(e.createdAt) ? [one(e.createdAt, "pay", "Клиентът отвори полетата за картата")] : [])),
    ...events.flatMap((e) => (e.type === "pay_failed" ? [one(e.createdAt, "bad", "Полетата за картата не се заредиха при клиента. Предложихме му страницата на Stripe.")] : [])),
    ...tries.map((t) => one(t.at, "bad", `Клиентът опита да плати, но не мина: ${t.why.charAt(0).toLowerCase()}${t.why.slice(1)}`)),
  ];
  const past = [
    one(order.createdAt, "order", "Клиентът поръча с карта, но не плати"),
    ...(mailAt ? [failed ? one(mailAt, "bad", "Имейлът до клиента не можа да се изпрати. Обади му се.") : one(mailAt, "mail", "Пратихме му имейл с линк да довърши поръчката", "sent")] : []),
    ...events.flatMap((e) => (e.type === "called" ? [one(e.createdAt, "call", "Звъняхме на клиента")] : [])),
    ...byCustomer,
  ].sort((a, b) => a.at.getTime() - b.at.getTime());

  const steps: StoryStep[] = [];
  for (const step of past) {
    const before = steps.at(-1);
    if (before && before.text === step.text) Object.assign(before, { at: step.at, times: before.times + 1 });
    else steps.push({ ...step });
  }

  if (confirming) steps.push({ at: null, kind: "next", text: "Сега плащането чака клиента да го потвърди в банковото си приложение", times: 1 });
  else if (noMoreTries && !tries.length) steps.push({ at: null, kind: "unknown", text: "Няма опит за плащане в Stripe: картата не е стигала до банката", times: 1 });

  const waiting = order.status === "new";
  if (!mailAt && waiting) {
    // It goes when the payment page opened last runs out.
    const due = new Date(Math.max(placed, ...sorted.map((p) => p.at.getTime())) + PAY_WITHIN_MINUTES * MINUTE);
    if (pages === null) steps.push({ at: null, kind: "unknown", text: "Дали е пратен имейл, сега не може да се провери. Обнови страницата след малко.", times: 1 });
    else if (now.getTime() - due.getTime() > 15 * MINUTE) steps.push({ at: null, kind: "bad", text: "Имейлът до клиента трябваше вече да е тръгнал, но не е пратен. Обади му се.", times: 1 });
    else steps.push({ at: due, kind: "next", text: "Още не е пратен имейл. Тръгва сам, ако дотогава не е платено", times: 1, mail: "coming" });
  }
  if (mailAt && !failed && !byCustomer.some((s) => s.at >= mailAt)) {
    steps.push({
      at: null,
      kind: "unknown",
      text: noted
        ? waiting
          ? "След имейла клиентът още не е влизал"
          : "След имейла клиентът не е влизал"
        : "Дали клиентът е влизал след имейла, не се знае: тогава сайтът още не го записваше. Влезе ли отсега нататък, ще пише тук.",
      times: 1,
    });
  }
  if (waiting) steps.push({ at: new Date(placed + PAY_DEADLINE_HOURS * 60 * MINUTE), kind: "next", text: "Поръчката се отказва сама, ако дотогава не е платена", times: 1 });
  else if (order.note?.includes("Отказана автоматично")) steps.push({ at: null, kind: "bad", text: "Поръчката се отказа сама, защото не беше платена", times: 1 });
  return steps;
}

/** Cancelled without having been paid by card: what was done to have it finished can be read for as long as it is kept. */
export const wasNeverPaid = (o: Pick<Order, "status" | "payment" | "paidAt" | "source" | "createdAt">) =>
  stripeConfigured() && o.status === "cancelled" && o.payment === "card" && !o.paidAt && o.source === "site" && Date.now() - o.createdAt.getTime() < VISIT_KEEP_DAYS * 86_400_000;

/**
 * The payment pages Stripe has for the order, or null when it does not answer. `intent` is Stripe's payment: a page gets
 * one when the customer presses "Pay".
 */
async function paymentPages(order: Order) {
  const from = Math.floor(order.createdAt.getTime() / 1000);
  try {
    const all = await stripe()
      .checkout.sessions.list({ created: { gte: from - 60, lte: from + (PAY_DEADLINE_HOURS + 2) * 3600 }, limit: 100 }, { timeout: 6000, maxNetworkRetries: 1 })
      .autoPagingToArray({ limit: 1000 });
    return all.filter((s) => s.metadata?.orderId === String(order.id)).map((s) => ({
        at: new Date(s.created * 1000),
        last: s.metadata?.last === "1",
        panel: s.ui_mode === "embedded_page",
        status: s.status,
        intent: typeof s.payment_intent === "string" ? s.payment_intent : (s.payment_intent?.id ?? null),
      }));
  } catch (e) {
    console.error("Payment pages not read", order.number, e);
    return null;
  }
}

/** Whether the bank is waiting for the customer to confirm the payment they began. */
const waitsForBank = (intent: string) =>
  stripe()
    .paymentIntents.retrieve(intent, {}, { timeout: 4000, maxNetworkRetries: 0 })
    .then((p) => p.status === "requires_action")
    .catch(() => false);

async function failedTries(order: Order) {
  // Failed payments reach our copy only when it is brought up to date; a slow Stripe must not hold the page.
  await Promise.race([syncStripeIfStale(60).catch(() => {}), new Promise((done) => setTimeout(done, 5000))]);
  const rows = await db
    .select({ at: stripePayments.created, intent: stripePayments.paymentIntent, data: stripePayments.data })
    .from(stripePayments)
    .where(and(eq(stripePayments.status, "failed"), gte(stripePayments.created, order.createdAt), sql`json_extract(${stripePayments.data}, '$.orderNumber') = ${order.number}`))
    .orderBy(asc(stripePayments.created));
  return rows.map((r) => {
    const { failure } = parseDetails(r.data);
    return { at: r.at, intent: r.intent, why: failure ? failureText(failure) : "неизвестна причина" };
  });
}

const NOT_FINISHED_TEXT = failureText({ code: NOT_FINISHED, reason: null, message: null, bank: null });

export async function unpaidStory(order: Order) {
  const [events, pages, tries] = await Promise.all([
    db.select({ type: orderEvents.type, createdAt: orderEvents.createdAt }).from(orderEvents).where(eq(orderEvents.orderId, order.id)).orderBy(asc(orderEvents.id)),
    paymentPages(order),
    failedTries(order),
  ]);
  const begun = (pages ?? []).filter((p) => p.intent);
  const confirming = (await Promise.all(begun.filter((p) => p.status === "open").map((p) => waitsForBank(p.intent!)))).some(Boolean);
  // Begun on a page that has run out since, and our copy does not have it yet.
  const left = begun.filter((p) => p.status === "expired" && !tries.some((t) => t.intent === p.intent)).map((p) => ({ at: p.at, why: NOT_FINISHED_TEXT }));
  const noMoreTries = pages !== null && pages.length > 0 && begun.length === 0 && (await triesKnown());
  return buildStory({ order, events, pages, tries: [...tries, ...left], confirming, noMoreTries, now: new Date() });
}
