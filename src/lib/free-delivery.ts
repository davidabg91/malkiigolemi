// A product can ship free with one or more couriers (Админ → Продукти). The rule, in one place for the
// catalogue, the cart, the checkout and the order itself:
//   - the order is one parcel, so a product that ships free makes the whole order's delivery free;
//   - only with a courier named on the product, and only where that product says: an office or a locker,
//     and a street address when the admin ticked that too (one tick for all its couriers);
//   - only when the order is paid by card online: with cash on delivery the usual prices apply (the shop's
//     decision, 2026-11-29), and so they do with any other courier (see shippingFor in site.ts).

import { COURIERS, type CourierId } from "./couriers";

/** A product's own free delivery: the courier, and whether a street address is covered too. */
export type FreeDelivery = { courier: CourierId; address: boolean };

/**
 * The two product columns, as they come on a product, a card or a remembered cart line. `freeDelivery` holds
 * the couriers as a comma-separated list ("econt,speedy"); a product marked before that holds just one.
 */
export type FreeDeliverySource = { freeDelivery?: string | null; freeDeliveryAddress?: boolean | null };

/** The couriers a product can ship free with, in the order the admin sees them. */
export const FREE_DELIVERY_COURIERS: CourierId[] = ["boxnow", "econt", "speedy", "pigeon"];

const NAMES: Record<CourierId, { name: string; with: string }> = {
  boxnow: { name: "BoxNow", with: "с BoxNow" },
  econt: { name: "Еконт", with: "с Еконт" },
  speedy: { name: "Спиди", with: "със Спиди" },
  pigeon: { name: "Pigeon Express", with: "с Pigeon Express" },
};

/** The couriers in a stored list, known ones only, once each, in the admin's order. */
export function freeDeliveryCouriers(value: string | null | undefined): CourierId[] {
  const named = new Set((value ?? "").split(",").map((v) => v.trim()));
  return FREE_DELIVERY_COURIERS.filter((c) => named.has(c));
}

/** The list as it is stored on the product: null when there is none. */
export const storeFreeDelivery = (couriers: string[]) => freeDeliveryCouriers(couriers.join(",")).join(",") || null;

/** The product's own free deliveries, one per courier; empty for a product without any. */
export function freeDeliveriesOf(p: FreeDeliverySource): FreeDelivery[] {
  return freeDeliveryCouriers(p.freeDelivery).map((courier) => ({ courier, address: Boolean(p.freeDeliveryAddress) && COURIERS[courier].hasAddress }));
}

/** Every free delivery among the products of a cart or an order, one per courier. */
export function freeOffers(items: FreeDeliverySource[]): FreeDelivery[] {
  const byCourier = new Map<CourierId, FreeDelivery>();
  for (const item of items) {
    for (const free of freeDeliveriesOf(item)) {
      const known = byCourier.get(free.courier);
      byCourier.set(free.courier, { courier: free.courier, address: free.address || Boolean(known?.address) });
    }
  }
  return FREE_DELIVERY_COURIERS.flatMap((c) => byCourier.get(c) ?? []);
}

/** Whether this offer covers that way of delivery (a DELIVERY_METHODS id). */
function covers(offer: FreeDelivery, delivery: string) {
  const courier = COURIERS[offer.courier];
  if (delivery === "office") return courier.hasOffices;
  if (delivery === "box") return courier.hasBoxes;
  return delivery === "address" && offer.address;
}

/** The order's payment, as the checkout and the orders table name it. */
export type FreeDeliveryPayment = "cod" | "card" | (string & {});

/**
 * The condition as the shop words it, after the courier: "Безплатна доставка с Еконт при плащане с карта в сайта".
 * "в сайта" is there because customers took it for paying by card to the courier too, which is cash on delivery.
 */
export const FREE_DELIVERY_CARD = "при плащане с карта в сайта";

/** Whether an order with these offers, paid this way, pays nothing for this delivery with this courier. */
export function shipsFree(offers: FreeDelivery[] | null | undefined, delivery: string, courier: string | null | undefined, payment: FreeDeliveryPayment | null | undefined) {
  return payment === "card" && Boolean(offers?.some((o) => o.courier === courier && covers(o, delivery)));
}

/** The courier that makes this way of delivery free for these offers, if there is one. */
export function freeCourierFor(offers: FreeDelivery[], delivery: string): CourierId | null {
  return offers.find((o) => covers(o, delivery))?.courier ?? null;
}

/** The way of delivery an offer is free for, cheapest for the shop first: what the checkout proposes. */
export function freeDeliveryMethod(offer: FreeDelivery): "box" | "office" {
  return COURIERS[offer.courier].hasOffices ? "office" : "box";
}

/**
 * The offer the checkout starts on: one with offices first, where the customer can also choose cash on delivery.
 * A locker takes card payments only, so starting there would greet everyone with that choice closed.
 */
export const startingOffer = (offers: FreeDelivery[]): FreeDelivery | null => offers.find((o) => COURIERS[o.courier].hasOffices) ?? offers[0] ?? null;

/** "BoxNow", "Еконт": the courier as the shop words it. */
export const freeDeliveryCourier = (free: FreeDelivery) => NAMES[free.courier].name;

/** "с BoxNow", "със Спиди": what follows "Безплатна доставка". */
export const freeDeliveryWith = (free: FreeDelivery) => NAMES[free.courier].with;

/** "до автомат", "до офис или автомат", "до офис, автомат или адрес". */
export function freeDeliveryWhere(free: FreeDelivery) {
  const courier = COURIERS[free.courier];
  const places = [courier.hasOffices && "офис", courier.hasBoxes && "автомат", free.address && "адрес"].filter((p): p is string => Boolean(p));
  return `до ${places.length > 1 ? `${places.slice(0, -1).join(", ")} или ${places[places.length - 1]}` : places[0]}`;
}

/** "Еконт", "Еконт или Спиди", "BoxNow, Еконт или Спиди". */
export function freeDeliveryNames(list: FreeDelivery[]) {
  const names = list.map((f) => NAMES[f.courier].name);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} или ${names[names.length - 1]}` : (names[0] ?? "");
}

/** "с Еконт", "с Еконт или Спиди", "със Спиди или BoxNow": what follows "Безплатна доставка" for several couriers. */
export function freeDeliveryWithAll(list: FreeDelivery[]) {
  if (list.length === 0) return "";
  const first = freeDeliveryWith(list[0]);
  return `${first.slice(0, first.indexOf(" "))} ${freeDeliveryNames(list)}`;
}

/** "Безплатна доставка с Еконт до офис или автомат при плащане с карта в сайта": the whole promise in one line, for one courier. */
export const freeDeliveryLine = (free: FreeDelivery) => `Безплатна доставка ${freeDeliveryWith(free)} ${freeDeliveryWhere(free)} ${FREE_DELIVERY_CARD}`;
