/**
 * What the shop tells the customer about getting a product: nothing on the cards when it is sent at once,
 * "Доставка 7 дни" (ordered in for the customer, pale orange) or "Очаква се" (on its way to the shop, blue).
 * The admin picks it in the product form. It is information only: the shop does not count its goods, and every
 * product on sale can be ordered. One that should not be ordered is hidden (`products.active`).
 */
export const AVAILABILITY = ["available", "delivery", "expected"] as const;
export type Availability = (typeof AVAILABILITY)[number];

type Source = { availability?: string | null; deliveryTime?: string | null };

export const AVAILABILITY_OPTIONS: { id: Availability; label: string; hint: string }[] = [
  { id: "available", label: "Веднага", hint: "При теб е и не се чака." },
  { id: "delivery", label: "С доставка", hint: "Поръчва се за клиента. Напиши срока." },
  { id: "expected", label: "Очаква се", hint: "Предстои да пристигне. Клиентът може да го поръча отсега." },
];

/**
 * A cart line saved on the customer's device before the status existed has none: a delivery time then
 * means "delivery". "Delivery" without a time says nothing, so it counts as sent at once.
 */
export function availabilityOf(p: Source): Availability {
  if (p.availability === "expected") return "expected";
  if (p.availability === "available") return "available";
  return p.deliveryTime ? "delivery" : "available";
}

/** The status as the customer reads it on a product. */
export function deliveryState(p: Source): { kind: Availability; label: string } {
  const kind = availabilityOf(p);
  if (kind === "expected") return { kind, label: p.deliveryTime ? `Очаква се ${p.deliveryTime}` : "Очаква се" };
  if (kind === "delivery") return { kind, label: `Доставка ${p.deliveryTime}` };
  return { kind, label: "Изпраща се до 24 часа" };
}

/** What an order line remembers about delivery (shown as "Срок за доставка: …"), or null for goods sent at once. */
export function deliveryNote(p: Source): string | null {
  const kind = availabilityOf(p);
  if (kind === "delivery") return p.deliveryTime ?? null;
  if (kind === "expected") return p.deliveryTime ? `очаква се ${p.deliveryTime}` : "очаква се";
  return null;
}
