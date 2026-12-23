import "server-only";
import { createHash } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { db } from "@/db";
import { categories, orders, products, type Order, type OrderItem } from "@/db/schema";
import { courierName } from "./couriers";
import { boxnowTrackingUrl } from "./boxnow";
import { econtTrackingUrl } from "./econt";
import { formatPrice } from "./format";
import { sendMail } from "./mail";
import { escapeHtml, mailCompany, mailContacts, mailFacts, mailLayout, mailLink, mailProducts, mailSmall, mailSteps, mailText, mailTotals } from "./mail-layout";
import { noteOrderEvent } from "./order-events";
import { notifyAdminsNewOrder } from "./push";
import { DELIVERY_METHODS, site, STORE, WITHDRAWAL_DAYS } from "./site";

type MailItem = Pick<OrderItem, "name" | "qty" | "price"> & {
  color?: string | null;
  deliveryTime?: string | null;
  /** The address of the small picture and of the product's page (see `productLinks`). */
  photo?: string | null;
  href?: string | null;
};
/** An order as the e-mails need it; real ones come from the database, samples are made up. */
export type MailOrder = Pick<
  Order,
  "id" | "number" | "name" | "phone" | "email" | "delivery" | "courier" | "officeName" | "city" | "address" | "note" | "payment" | "shipping" | "discount" | "pointsUsed" | "total" | "dueOnDelivery" | "trackingNumber"
> & { source?: Order["source"]; items: MailItem[] };
export type Mail = { subject: string; html: string };

/**
 * Each product's small picture and page, by product id. The picture is there for a hidden product too, the page
 * only while customers can open it.
 */
export async function productLinks(ids: (number | null)[]): Promise<Map<number, { photo: string | null; href: string | null }>> {
  const wanted = [...new Set(ids.filter((id): id is number => id !== null))];
  if (!wanted.length) return new Map();
  const parent = alias(categories, "parent");
  const rows = await db
    .select({ id: products.id, slug: products.slug, image: products.image, active: products.active, category: categories.active, parent: parent.active })
    .from(products)
    .leftJoin(categories, eq(products.categoryId, categories.id))
    .leftJoin(parent, eq(categories.parentId, parent.id))
    .where(inArray(products.id, wanted));
  return new Map(
    rows.map((p) => [
      p.id,
      {
        // The mark changes with the photo, so a mail program never shows a kept copy of an older one.
        photo: p.image ? `${site.url}/mail-photo/${p.id}.jpg?v=${createHash("sha1").update(p.image).digest("hex").slice(0, 8)}` : null,
        href: p.active && p.category !== false && p.parent !== false ? `${site.url}/produkt/${p.slug}` : null,
      },
    ]),
  );
}

async function loadOrder(id: number) {
  const order = await db.query.orders.findFirst({ where: eq(orders.id, id), with: { items: true } });
  if (!order) return undefined;
  // The letter goes out without pictures rather than not at all.
  const links = await productLinks(order.items.map((i) => i.productId)).catch((e) => {
    console.error("Mail pictures failed", e);
    return new Map() as Awaited<ReturnType<typeof productLinks>>;
  });
  return { ...order, items: order.items.map((i) => ({ ...i, ...(i.productId === null ? undefined : links.get(i.productId)) })) };
}

function deliveryLine(o: MailOrder) {
  if (o.delivery === "store") return `Вземане от магазина: ${STORE.address}`;
  const method = DELIVERY_METHODS.find((d) => d.id === o.delivery)?.label ?? o.delivery;
  const courier = courierName(o.courier);
  const where = o.officeName || [o.city, o.address].filter(Boolean).join(", ");
  return `${method}${courier ? ` с ${courier}` : ""}: ${where}`;
}

function paymentLine(o: MailOrder) {
  if (o.payment === "card") return `С карта онлайн${o.dueOnDelivery > 0 ? `, а ${formatPrice(o.dueOnDelivery)} за доставката при получаване` : ""}`;
  return o.delivery === "store" ? "При вземане от магазина" : "Наложен платеж (в брой или с карта при куриера)";
}

/** The products, each with its picture and a link to its page. `review` sends the reader to the product's reviews instead. */
const productList = (o: MailOrder, review = false) =>
  mailProducts(
    o.items.map((i) => ({
      name: i.name,
      details: [
        ...(i.color ? [i.color] : []),
        i.qty > 1 ? `${i.qty} бр. × ${formatPrice(i.price)}` : "1 бр.",
        ...(i.deliveryTime && !review ? [`Срок за доставка: ${i.deliveryTime}`] : []),
      ],
      total: formatPrice(i.price * i.qty),
      photo: i.photo,
      href: i.href && review ? `${i.href}#otzivi` : i.href,
      linkLabel: review ? "Напиши отзив" : undefined,
    })),
  );

const productsWithTotals = (o: MailOrder) =>
  productList(o) +
  mailTotals([
    ["Доставка", o.shipping === 0 ? "Безплатно" : formatPrice(o.shipping)],
    ...(o.discount > 0 ? [[`Отстъпка с ${o.pointsUsed} точки`, `−${formatPrice(o.discount)}`] as [string, string]] : []),
    ["Общо", formatPrice(o.total)],
    ...(o.dueOnDelivery > 0
      ? ([
          ["Платено с карта", formatPrice(o.total - o.dueOnDelivery)],
          ["Остава при получаване", formatPrice(o.dueOnDelivery)],
        ] as [string, string][])
      : []),
  ]);

/** Where the order has got to; an order from the Facebook group follows its own steps, so it gets none. */
const steps = (o: MailOrder, current: number) =>
  o.source === "facebook" ? "" : mailSteps(["Приета", "Потвърдена", ...(o.delivery === "store" ? ["Готова за вземане", "Взета"] : ["Изпратена", "Доставена"])], current);

const deliveryAndPayment = (o: MailOrder) =>
  mailFacts([
    ["Доставка", escapeHtml(deliveryLine(o))],
    ["Плащане", escapeHtml(paymentLine(o))],
    ["Бележка", o.note && escapeHtml(o.note)],
  ]);

/** Trader details and the consumer's key rights, which belong in the confirmation of a distance contract (ЗЗП чл. 51). */
function legalFooter() {
  return `${mailContacts()}${mailSmall(
    `Можеш да се откажеш от покупката в ${WITHDRAWAL_DAYS}-дневен срок от получаването, без да посочваш причина: ${mailLink(`${site.url}/otkaz`, "Откажете се от договора тук")}. Стоките са с 2-годишна законова гаранция за съответствие.`,
  )}${mailSmall(`${mailLink(`${site.url}/usloviya`, "Общи условия")} &nbsp;·&nbsp; ${mailLink(`${site.url}/poveritelnost`, "Поверителност")}`)}${mailCompany()}`;
}
const shortFooter = () => mailContacts() + mailCompany();

const firstName = (o: MailOrder) => escapeHtml(o.name.split(" ")[0]);
/** The order's own page: its status, the courier's tracking and the details, open without an account. */
const orderPage = (o: MailOrder, label = "Виж поръчката") => ({ href: `${site.url}/porachka/${encodeURIComponent(o.number)}`, label });
const orderNumber = (o: MailOrder) => `Поръчка ${o.number}`;

export function orderPlacedMail(o: MailOrder): Mail {
  const text = `Получихме поръчката ти и ще ти се обадим на ${o.phone} за потвърждение.`;
  const body = `${steps(o, 0)}${mailText(`Здравей, ${firstName(o)}! ${escapeHtml(text)}`)}${productsWithTotals(o)}${deliveryAndPayment(o)}`;
  return {
    subject: `Поръчка ${o.number} е приета`,
    html: mailLayout("Благодарим за поръчката!", body, { icon: "check", under: orderNumber(o), preheader: text, cta: orderPage(o), footer: legalFooter() }),
  };
}

export function orderConfirmedMail(o: MailOrder): Mail {
  const pickup = o.delivery === "store";
  const text = `Потвърдихме поръчката ти и я подготвяме ${pickup ? "за взимане от магазина" : "за изпращане"}. ${pickup ? "Ще ти пишем отново, когато е готова и те чака." : "Ще ти пишем отново, когато я предадем на куриера."}`;
  const body = `${steps(o, 1)}${mailText(`Здравей, ${firstName(o)}! ${text}`)}${productsWithTotals(o)}${deliveryAndPayment(o)}`;
  return {
    subject: `Поръчка ${o.number} е потвърдена`,
    html: mailLayout("Поръчката е потвърдена", body, { icon: "box", under: orderNumber(o), preheader: text, cta: orderPage(o), footer: legalFooter() }),
  };
}

/** A pickup order is ready: the shop's word for "shipped" when nothing travels. */
export function orderReadyMail(o: MailOrder): Mail {
  const text = "Поръчката ти е готова и те чака в магазина.";
  const body = `${steps(o, 2)}${mailText(`Здравей, ${firstName(o)}! ${text}`)}${mailFacts([
    ["Адрес", `${escapeHtml(STORE.address)}<br>${mailLink(STORE.mapsUrl, "Виж на картата")}`],
    ["Работно време", escapeHtml(site.workHours.replace(/\s*\(.*\)$/, ""))],
    ["При взимане плащаш", o.payment !== "card" && `<strong>${escapeHtml(formatPrice(o.total))}</strong>`],
  ])}<div style="height:12px;line-height:12px;font-size:0">&nbsp;</div>${productsWithTotals(o)}`;
  return {
    subject: `Поръчка ${o.number} те чака в магазина`,
    html: mailLayout("Поръчката те чака", body, { icon: "store", under: orderNumber(o), preheader: text, cta: orderPage(o), footer: legalFooter() }),
  };
}

export function shopNewOrderMail(o: MailOrder): Mail {
  const body = `${mailFacts([
    ["Клиент", `<strong>${escapeHtml(o.name)}</strong>`],
    ["Телефон", mailLink(`tel:${o.phone.replace(/[^+\d]/g, "")}`, o.phone)],
    ["Имейл", o.email && mailLink(`mailto:${o.email}`, o.email)],
  ], true)}<div style="height:12px;line-height:12px;font-size:0">&nbsp;</div>${productsWithTotals(o)}${deliveryAndPayment(o)}`;
  return {
    subject: `Нова поръчка ${o.number} — ${formatPrice(o.total)}`,
    html: mailLayout("Нова поръчка", body, {
      icon: "bell",
      under: `${o.number} · ${formatPrice(o.total)}`,
      preheader: `${o.name}: ${o.items.map((i) => i.name).join(", ")}`,
      cta: { href: `${site.url}/admin/porachki/${o.id}`, label: "Отвори поръчката" },
    }),
  };
}

export function orderShippedMail(o: MailOrder): Mail {
  const text = "Поръчката ти е изпратена.";
  const trackingUrl = !o.trackingNumber ? null : o.courier === "econt" ? econtTrackingUrl(o.trackingNumber) : o.courier === "boxnow" ? boxnowTrackingUrl(o.trackingNumber) : null;
  const body = `${steps(o, 2)}${mailText(`Здравей, ${firstName(o)}! ${text}`)}${mailFacts([
    ["Доставка", escapeHtml(deliveryLine(o))],
    ["Товарителница", o.trackingNumber && `<strong>${escapeHtml(o.trackingNumber)}</strong>${trackingUrl ? `<br>${mailLink(trackingUrl, "Проследи пратката")}` : ""}`],
    ["При получаване плащаш", (o.payment !== "card" || o.dueOnDelivery > 0) && `<strong>${escapeHtml(formatPrice(o.payment === "card" ? o.dueOnDelivery : o.total))}</strong><br>Можеш да прегледаш пратката, преди да платиш.`],
  ])}<div style="height:12px;line-height:12px;font-size:0">&nbsp;</div>${productsWithTotals(o)}`;
  return {
    subject: `Поръчка ${o.number} е изпратена`,
    html: mailLayout("Поръчката ти пътува", body, { icon: "truck", under: orderNumber(o), preheader: text, cta: orderPage(o, "Проследи поръчката"), footer: legalFooter() }),
  };
}

export function orderDeliveredMail(o: MailOrder): Mail {
  const pickup = o.delivery === "store";
  const text = `Поръчката ти е ${pickup ? "взета от магазина" : "доставена"}. Благодарим ти, че пазарува от нас!`;
  const body = `${steps(o, 3)}${mailText(`Здравей, ${firstName(o)}! ${text}`)}${mailText(
    "Ако имаш профил при нас, ще се радваме да оцениш продуктите. Отзивът ти помага и на другите да изберат.",
  )}${productList(o, true)}${mailFacts([["Нещо не е наред с поръчката?", `Пиши ни на ${mailLink(`mailto:${site.email}`, site.email)} или се обади на ${mailLink(site.phoneHref, site.phone)}.`]])}`;
  return {
    subject: `Поръчка ${o.number} е ${pickup ? "взета" : "доставена"}`,
    html: mailLayout(pickup ? "Поръчката е взета" : "Поръчката е доставена", body, { icon: "home", under: orderNumber(o), preheader: text, cta: orderPage(o), footer: legalFooter() }),
  };
}

/**
 * `refund` says what happened to money paid by card: "done" when it has gone back, "coming" when the shop
 * still has to return it, "none" when nothing was paid.
 */
export function orderCancelledMail(o: MailOrder, refund: "done" | "coming" | "none"): Mail {
  const text = "Поръчката ти е отказана и няма да бъде изпратена.";
  const sum = `<strong>${escapeHtml(formatPrice(o.total - o.dueOnDelivery))}</strong>`;
  const body = `${mailText(`Здравей, ${firstName(o)}! ${text}`)}${productList(o)}${mailFacts([
    [
      "Върната сума",
      refund === "done"
        ? `${sum} е върната по картата, с която плати. Банката я показва до няколко работни дни.`
        : refund === "coming" && `${sum} ще бъде върната по картата, с която плати. Пиши ни, ако не я получиш до няколко дни.`,
    ],
    ["Точки", o.pointsUsed > 0 && `Използваните ${o.pointsUsed} точки са върнати в профила ти.`],
    ["Това е грешка или имаш въпроси?", `Пиши ни на ${mailLink(`mailto:${site.email}`, site.email)} или се обади на ${mailLink(site.phoneHref, site.phone)}.`],
  ])}`;
  return {
    subject: `Поръчка ${o.number} е отказана`,
    html: mailLayout("Поръчката е отказана", body, { icon: "cancel", under: orderNumber(o), preheader: text, cta: orderPage(o), footer: mailCompany() }),
  };
}

/** "Получихме поръчката ти" to the customer, and a short note (and a phone notification) to the shop. Never throws. */
export async function sendOrderPlaced(orderId: number) {
  const o = await loadOrder(orderId).catch(() => undefined);
  if (!o) return;
  const toCustomer = orderPlacedMail(o);
  await sendMail(o.email, toCustomer.subject, toCustomer.html);
  const toShop = shopNewOrderMail(o);
  await sendMail(site.email, toShop.subject, toShop.html, o.email);
  await notifyAdminsNewOrder(orderId);
}

export const orderAwaitingSubject = (number: string) => `Поръчка ${number} чака да я довършиш`;

/**
 * A card order whose payment page ran out: the link to its page, where it can be paid by card or (not to a locker)
 * changed to paying on delivery.
 */
export function orderAwaitingMail(o: MailOrder): Mail {
  const cash = o.delivery === "box" ? "" : ` или да избереш плащане ${o.delivery === "store" ? "при вземане от магазина" : "при доставка"}`;
  const text = "Записахме поръчката ти, но плащането с карта не е завършено и още не я подготвяме.";
  const body = `${mailText(`Здравей, ${firstName(o)}! ${text}`)}${mailText(
    `От бутона най-долу можеш да платиш с карта${cash}. Продуктите вече са в поръчката, не е нужно да ги избираш отново.`,
  )}${productsWithTotals(o)}${mailFacts([
    ["Доставка", escapeHtml(deliveryLine(o))],
    ["Срок", `Ако не я довършиш до 24 часа от поръчването, поръчката се отказва автоматично и не дължиш нищо.`],
  ])}`;
  return {
    subject: orderAwaitingSubject(o.number),
    // The mark on the link tells the admin that the customer came from this e-mail (components/OrderVisit.tsx).
    html: mailLayout("Остава една стъпка", body, { icon: "card", under: orderNumber(o), preheader: text, cta: { href: `${orderPage(o).href}?ot=imeil`, label: "Довърши поръчката" }, footer: shortFooter() }),
  };
}

/** The same e-mail as the customer of this order gets it, for the admin to see. */
export async function awaitingMailOf(orderId: number): Promise<Mail | undefined> {
  const o = await loadOrder(orderId);
  return o && orderAwaitingMail(o);
}

/** Sends it to the customer, and writes down for the admin whether it went out. Never throws. */
export async function sendOrderAwaiting(orderId: number) {
  const o = await loadOrder(orderId).catch(() => undefined);
  if (!o?.email) return;
  const mail = orderAwaitingMail(o);
  const sent = await sendMail(o.email, mail.subject, mail.html);
  await noteOrderEvent(orderId, sent ? "mail_sent" : "mail_failed");
}

/**
 * The shop changed an order that is not sent yet: it goes another way (`moved`), or other orders of the customer were
 * put into it (`merged`: their numbers). Says what they pay, as nothing about the money may be left to guess.
 */
export function orderChangedMail(o: MailOrder, { merged, moved }: { merged: string[]; moved: boolean }): Mail {
  const all = [o.number, ...merged];
  const numbers = `${all.slice(0, -1).join(", ")} и ${all.at(-1)}`;
  const text = merged.length
    ? `Събрахме поръчки ${numbers} в една. Ще ги получиш заедно, под номер ${o.number}.${moved ? " Сменихме и доставката: по-долу виждаш къде ще ги получиш." : ""}`
    : "Сменихме доставката на поръчката ти. По-долу виждаш къде ще я получиш.";
  const paidFor = merged.length === 0 ? "" : merged.length === 1 ? "и за двете поръчки " : "за всички поръчки ";
  const money =
    o.payment === "card"
      ? `Платеното с карта ${paidFor}остава${o.dueOnDelivery > 0 ? `. За новата доставка доплащаш ${formatPrice(o.dueOnDelivery)} при получаване.` : " и не дължиш нищо повече."}`
      : `При ${o.delivery === "store" ? "взимане" : "получаване"} плащаш ${formatPrice(o.total)}.`;
  const body = `${mailText(`Здравей, ${firstName(o)}! ${escapeHtml(text)}`)}${mailText(escapeHtml(money))}${productsWithTotals(o)}${mailFacts([
    ["Доставка", escapeHtml(deliveryLine(o))],
    ["Плащане", escapeHtml(paymentLine(o))],
    ["Нещо не е както го искаш?", `Пиши ни на ${mailLink(`mailto:${site.email}`, site.email)} или се обади на ${mailLink(site.phoneHref, site.phone)}.`],
  ])}`;
  return {
    subject: merged.length ? `Поръчки ${numbers} пътуват заедно` : `Нова доставка за поръчка ${o.number}`,
    html: mailLayout(merged.length === 0 ? "Доставката е сменена" : merged.length === 1 ? "Две поръчки, една пратка" : "Поръчките ти пътуват заедно", body, {
      icon: merged.length ? "box" : "truck",
      under: orderNumber(o),
      preheader: text,
      cta: orderPage(o),
      footer: legalFooter(),
    }),
  };
}

/** Sends it to the customer. Never throws. */
export async function sendOrderChanged(orderId: number, change: { merged: string[]; moved: boolean }) {
  const o = await loadOrder(orderId).catch(() => undefined);
  if (!o?.email) return;
  const mail = orderChangedMail(o, change);
  await sendMail(o.email, mail.subject, mail.html);
}

/** The e-mail for the status the order has now, or null when that step is not announced by e-mail. */
export function orderStatusMail(o: MailOrder & Pick<Order, "status" | "source" | "paidAt" | "refundedAt">): Mail | null {
  const pickup = o.delivery === "store";
  // An order gathered from the Facebook group is followed in the group's chat; only its parcel is announced here.
  if (o.source === "facebook") return o.status === "shipped" && !pickup ? orderShippedMail(o) : null;
  switch (o.status) {
    case "confirmed":
      return orderConfirmedMail(o);
    case "shipped":
      return pickup ? orderReadyMail(o) : orderShippedMail(o);
    case "delivered":
      return orderDeliveredMail(o);
    case "cancelled":
      // A card order that was never paid got no "order received" e-mail, and the one asking to finish it
      // (orderAwaitingMail) already says that it is cancelled by itself.
      if (o.payment === "card" && !o.paidAt) return null;
      return orderCancelledMail(o, o.refundedAt ? "done" : o.paidAt ? "coming" : "none");
    default:
      return null;
  }
}

/**
 * Tells the customer by e-mail where the order has got to: confirmed, on its way (or waiting in the shop),
 * delivered, cancelled. Call it after the status has changed (and after a refund was tried). Never throws.
 */
export async function sendOrderStatus(orderId: number) {
  const o = await loadOrder(orderId).catch(() => undefined);
  if (!o?.email) return;
  const mail = orderStatusMail(o);
  if (mail) await sendMail(o.email, mail.subject, mail.html);
}
