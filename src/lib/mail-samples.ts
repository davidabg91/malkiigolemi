import "server-only";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { products } from "@/db/schema";
import { sendMail } from "./mail";
import {
  type Mail,
  type MailOrder,
  orderCancelledMail,
  orderChangedMail,
  orderConfirmedMail,
  orderDeliveredMail,
  orderAwaitingMail,
  orderPlacedMail,
  orderReadyMail,
  orderShippedMail,
  productLinks,
  shopNewOrderMail,
} from "./order-mail";
import { confirmationHtml, confirmationSubject, shopWithdrawalMail } from "./withdrawals";

/** A made-up order, close to a real one, for previewing the e-mails. */
const sampleOrder: MailOrder = {
  id: 0,
  number: "LM-PRIMER25",
  name: "Мария Иванова",
  phone: "0888 123 456",
  email: "maria@example.com",
  delivery: "office",
  courier: "econt",
  officeName: "Еконт, Плевен — Сторгозия",
  city: "Плевен",
  address: "",
  note: "Моля, обадете се преди изпращане.",
  payment: "cod",
  shipping: 350,
  discount: 100,
  pointsUsed: 100,
  total: 3460,
  dueOnDelivery: 0,
  refundDue: 0,
  goodsDue: 0,
  trackingNumber: "1051234567890",
  items: [
    { name: "Кафе на зърна Lavazza Qualità Oro 1 кг", qty: 1, price: 2390 },
    { name: "Паста De Cecco Spaghetti №12 500 г", qty: 2, price: 410 },
  ],
};

/** The sample order with two products that are on sale now, so that the pictures and the links can be tried. */
async function orderWithRealProducts(): Promise<MailOrder> {
  const newest = await db
    .select({ id: products.id, name: products.name, price: products.price })
    .from(products)
    .where(and(eq(products.active, true), isNotNull(products.image)))
    .orderBy(desc(products.id))
    .limit(10);
  const links = await productLinks(newest.map((p) => p.id));
  const chosen = newest.filter((p) => links.get(p.id)?.href).slice(0, 2);
  if (chosen.length < 2) return sampleOrder;
  const items = chosen.map((p, i) => ({ name: p.name, qty: i + 1, price: p.price, ...links.get(p.id) }));
  return { ...sampleOrder, items, total: items.reduce((sum, i) => sum + i.price * i.qty, 0) + sampleOrder.shipping - sampleOrder.discount };
}

const sampleWithdrawal = {
  orderNumber: sampleOrder.number,
  name: sampleOrder.name,
  email: sampleOrder.email,
  details: "Паста De Cecco Spaghetti №12 500 г × 2",
  createdAt: new Date(),
};

/** Every e-mail the shop sends, filled with the sample data, in the order a customer would meet them. */
export async function samples(): Promise<Mail[]> {
  const sampleOrder = await orderWithRealProducts();
  const samplePickup: MailOrder = { ...sampleOrder, delivery: "store", courier: null, officeName: null, shipping: 0, total: sampleOrder.total - sampleOrder.shipping, trackingNumber: null };
  const samplePaid: MailOrder = { ...sampleOrder, payment: "card" };
  const changed = orderChangedMail({ ...samplePaid, shipping: 490, dueOnDelivery: 140, total: samplePaid.total + 140 }, { merged: [], moved: true });
  const joined = orderChangedMail(samplePaid, { merged: ["LM-PRIMER26"], moved: false });
  return [
    orderPlacedMail(sampleOrder),
    { ...orderAwaitingMail(samplePaid), subject: `${orderAwaitingMail(samplePaid).subject} (неплатена с карта)` },
    orderConfirmedMail(sampleOrder),
    { ...changed, subject: `${changed.subject} (сменена от магазина)` },
    { ...joined, subject: `${joined.subject} (обединени поръчки)` },
    orderShippedMail(sampleOrder),
    { ...orderReadyMail(samplePickup), subject: `${orderReadyMail(samplePickup).subject} (при вземане от магазина)` },
    orderDeliveredMail(sampleOrder),
    orderCancelledMail(sampleOrder, "none"),
    { ...orderCancelledMail(samplePaid, "done"), subject: `${orderCancelledMail(samplePaid, "done").subject} (платена с карта)` },
    { subject: confirmationSubject(sampleWithdrawal), html: confirmationHtml(sampleWithdrawal) },
    { ...shopNewOrderMail(sampleOrder), subject: `${shopNewOrderMail(sampleOrder).subject} (до магазина)` },
    { ...shopWithdrawalMail(sampleWithdrawal, true), subject: `${shopWithdrawalMail(sampleWithdrawal, true).subject} (до магазина)` },
  ];
}

/** Sends each sample to one address, marked "[Пример]". Returns how many went out. */
export async function sendSampleMails(to: string) {
  const mails = await samples();
  let sent = 0;
  for (const m of mails) {
    if (await sendMail(to, `[Пример] ${m.subject}`, m.html)) sent += 1;
  }
  return { sent, total: mails.length };
}
