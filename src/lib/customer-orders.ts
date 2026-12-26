import "server-only";
import { and, asc, inArray, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { type Order, orders } from "@/db/schema";
import { normalizePhone } from "./flags";
import { site } from "./site";
import { isAwaitingPayment } from "./stripe";

/**
 * One customer's orders: which one in turn an order is, and which came before it. Most people order without a profile,
 * so they are recognised by what their orders say.
 */

type Buyer = { userId: number | null; phone: string; email: string };

/** What an order says about who made it: phone and e-mail in one spelling, "" for what cannot tell people apart. */
export function buyerOf(o: Pick<Order, "userId" | "phone" | "email">): Buyer {
  const phone = normalizePhone(o.phone);
  const email = o.email.trim().toLowerCase();
  return { userId: o.userId, phone: phone.length >= 8 ? phone : "", email: email === site.email.toLowerCase() ? "" : email };
}

/** The same person, as far as the orders can tell: one profile, phone or e-mail. */
export function sameBuyer(a: Buyer, b: Buyer) {
  // Two different profiles are two customers, whatever else they share (the points belong to a profile).
  if (a.userId != null && b.userId != null) return a.userId === b.userId;
  return (a.phone !== "" && a.phone === b.phone) || (a.email !== "" && a.email === b.email);
}

const columns = {
  id: orders.id,
  number: orders.number,
  createdAt: orders.createdAt,
  status: orders.status,
  payment: orders.payment,
  paidAt: orders.paidAt,
  delivery: orders.delivery,
  total: orders.total,
  source: orders.source,
  userId: orders.userId,
  phone: orders.phone,
  email: orders.email,
  fbName: orders.fbName,
  fbUserId: orders.fbUserId,
};
export type CustomerOrder = Pick<Order, keyof typeof columns>;
/** The customer's other orders around one of them, each part from the oldest to the newest. */
export type CustomerOrders = { earlier: CustomerOrder[]; later: CustomerOrder[] };

type Person = Buyer & Pick<Order, "fbName" | "fbUserId">;
const SHOP_PHONE = normalizePhone(site.phone);
function personOf(o: CustomerOrder): Person {
  const b = buyerOf(o);
  // The shop's own number, typed on an order made by hand, is nobody's.
  return { ...b, phone: b.phone === SHOP_PHONE ? "" : b.phone, fbName: o.fbName, fbUserId: o.fbUserId };
}
/** Also by the Facebook profile; by the name there only when one of the two orders has no profile (as in lib/fb-orders.ts). */
function samePerson(a: Person, b: Person) {
  if (sameBuyer(a, b)) return true;
  if (a.userId != null && b.userId != null) return false;
  return a.fbUserId && b.fbUserId ? a.fbUserId === b.fbUserId : Boolean(a.fbName) && a.fbName === b.fbName;
}

const isBefore = (a: CustomerOrder, b: CustomerOrder) => a.createdAt.getTime() - b.createdAt.getTime() || a.id - b.id;

/** For each of these orders the others of the same customer. One that was put into another order is not counted by itself. */
export async function ordersOfCustomers(list: CustomerOrder[]): Promise<Map<number, CustomerOrders>> {
  if (!list.length) return new Map();
  const people = list.map((o) => ({ order: o, who: personOf(o) }));
  const all = <T,>(values: (T | null | "")[]) => [...new Set(values.filter((v): v is T => v != null && v !== ""))];
  const [profiles, phones, emails, fbIds, fbNames] = [
    all(people.map((p) => p.who.userId)),
    all(people.map((p) => p.who.phone.slice(-8))),
    all(people.map((p) => p.who.email)),
    all(people.map((p) => p.who.fbUserId)),
    all(people.map((p) => p.who.fbName)),
  ];
  const digits = sql`replace(replace(replace(replace(replace(replace(replace(${orders.phone}, ' ', ''), '-', ''), '+', ''), '/', ''), '(', ''), ')', ''), '.', '')`;
  const found = await db
    .select(columns)
    .from(orders)
    .where(
      and(
        ne(orders.status, "merged"),
        or(
          profiles.length ? inArray(orders.userId, profiles) : undefined,
          phones.length ? inArray(sql`substr(${digits}, -8)`, phones) : undefined,
          emails.length ? inArray(sql`lower(trim(${orders.email}))`, emails) : undefined,
          fbIds.length ? inArray(orders.fbUserId, fbIds) : undefined,
          fbNames.length ? inArray(orders.fbName, fbNames) : undefined,
          // Nothing is known of any of them.
          sql`0`,
        ),
      ),
    )
    .orderBy(asc(orders.createdAt), asc(orders.id));
  const others = found.map((o) => ({ order: o, who: personOf(o) }));
  return new Map(
    people.map(({ order, who }) => {
      const same = others.filter((x) => x.order.id !== order.id && samePerson(who, x.who)).map((x) => x.order);
      return [order.id, { earlier: same.filter((x) => isBefore(x, order) < 0), later: same.filter((x) => isBefore(x, order) > 0) }];
    }),
  );
}

/**
 * Which order in turn it is for the customer, by those before it that came to something: neither the cancelled ones nor
 * the ones still waiting for their card payment. The cancelled are told apart, for the admin to be careful.
 */
export function turnOf(earlier: CustomerOrder[]) {
  return { nth: earlier.filter((o) => o.status !== "cancelled" && !isAwaitingPayment(o)).length + 1, cancelled: earlier.filter((o) => o.status === "cancelled").length };
}
