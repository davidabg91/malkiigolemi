import { shipsFree, type FreeDelivery, type FreeDeliveryPayment } from "./free-delivery";

/** Everything brand-specific lives here so the shop can be re-skinned for the client in one place. */
export const site = {
  name: "Поръчки за малки и големи",
  tagline: "онлайн магазин",
  /** The shop's own domain, as shown to people (share images and the like). */
  domain: "malkiigolemi.com",
  /** Public address used in e-mails and links. Set SITE_URL when the shop moves to its own domain. */
  url: (process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "https://malkiigolemi.vercel.app")).replace(/\/$/, ""),
  title: "Поръчки за малки и големи — Онлайн магазин за цялото семейство",
  description:
    "Официален онлайн магазин на Facebook общността „Поръчки за малки и големи“. Разнообразие от качествени стоки, дрехи, козметика, хранителни продукти и всичко за дома с бърза и сигурна доставка.",
  phone: "0877 915 191",
  phoneHref: "tel:+359877915191",
  email: "krisonionline@gmail.com",
  address: "България · Доставка до всяка точка на страната",
  workHours: "Вторник – Петък, 11:30 – 18:30 (Поръчки денонощно)",
  announcement: "Официален сайт на Facebook групата „Поръчки за малки и големи“",
  facebookUrl: "https://www.facebook.com/groups/322039525838054",
  facebookGroupName: "Поръчки за малки и големи",
} as const;

/**
 * The trader behind the shop, as the law asks it to be shown (ЗЕТ чл. 4, ЗЗП чл. 47): footer, contacts,
 * terms, privacy policy and the withdrawal confirmation all read it from here.
 */
export const COMPANY = {
  name: "КРИСОНИ ОНЛАЙН ЕООД",
  eik: "208246034",
  /** ДДС номер; null while the company is not VAT-registered. */
  vatNumber: null as string | null,
  manager: "Иванка Петкова",
  address: "гр. Плевен 5800, ж.к. Сторгозия, бл. 13, ет. 5, ап. 26",
} as const;

/** Public bodies a customer can turn to; named in the terms and the privacy policy. */
export const AUTHORITIES = {
  kzp: {
    name: "Комисия за защита на потребителите (КЗП)",
    address: "гр. София 1000, пл. „Славейков“ № 4А",
    phone: "0700 111 22",
    url: "https://kzp.bg",
  },
  kzld: {
    name: "Комисия за защита на личните данни (КЗЛД)",
    address: "гр. София 1592, бул. „Проф. Цветан Лазаров“ № 2",
    url: "https://www.cpdp.bg",
  },
} as const;

/** Days a consumer has to withdraw from a distance contract (ЗЗП чл. 50). */
export const WITHDRAWAL_DAYS = 14;

export const DELIVERY_METHODS = [
  {
    id: "box",
    label: "До автомат",
    hint: "Денонощни автомати · безплатно над 25 € с карта",
    price: 0,
    addressLabel: "Автомат (име или адрес)",
  },
  {
    id: "office",
    label: "До офис на куриер",
    hint: "1–2 работни дни · безплатно над 25 € с карта",
    price: 350,
    addressLabel: "Офис на куриер",
  },
  {
    id: "address",
    label: "До адрес",
    hint: "Куриерът носи до вратата",
    price: 490,
    addressLabel: "Улица, номер, вход, етаж",
  },
  {
    id: "store",
    label: "От магазина",
    hint: "Взимаш сам от нашия магазин в Плевен",
    price: 0,
    addressLabel: "Магазин",
  },
] as const;

/** Physical shop used for the "pick up from the store" delivery option. */
const STORE_QUERY = "ул. Анастасия Димитрова 22, ж.к. Сторгозия, Плевен";
export const STORE = {
  city: "Плевен",
  street: "ж.к. Сторгозия, ул. „Анастасия Димитрова“ 22",
  address: "ж.к. Сторгозия, ул. „Анастасия Димитрова“ 22, Плевен",
  mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(STORE_QUERY)}`,
  embedUrl: `https://maps.google.com/maps?q=${encodeURIComponent(STORE_QUERY)}&z=16&output=embed`,
} as const;

export type DeliveryId = (typeof DELIVERY_METHODS)[number]["id"];

/** An order of goods worth at least this much, in euro cents, paid by card, ships free to an office or a locker. */
export const FREE_SHIPPING_FROM = 2500;
/** The promise as the shop words it: the top bar, the product page, the share picture. */
export const FREE_SHIPPING_LINE = "Безплатна доставка до офис или автомат над 25 € при плащане с карта";
/** The same promise, short, where there is little room (the top bar on a phone). */
export const FREE_SHIPPING_SHORT = "Безплатна доставка над 25 € с карта";

/** Whether the order's own size makes this delivery free: an office or a locker, any courier, paid by card, from FREE_SHIPPING_FROM up. */
export function shipsFreeByTotal(delivery: string, subtotal: number, payment?: FreeDeliveryPayment | null) {
  return payment === "card" && (delivery === "office" || delivery === "box") && subtotal >= FREE_SHIPPING_FROM;
}

/**
 * What delivery costs. To an office or a locker it is free from FREE_SHIPPING_FROM up when paid by card
 * (shop's decision 2026-12-16; cash on delivery always pays). A locker otherwise costs the same as an office.
 * `free` is the free delivery the order's products bring with them (lib/free-delivery.ts): with their courier,
 * paid by card, the order pays nothing.
 */
export function shippingFor(delivery: string, subtotal: number, courier?: string | null, free?: FreeDelivery[] | null, payment?: FreeDeliveryPayment | null) {
  const officePrice = DELIVERY_METHODS.find((d) => d.id === "office")!.price;
  if (delivery === "store" || shipsFree(free, delivery, courier, payment) || shipsFreeByTotal(delivery, subtotal, payment)) return 0;
  if (delivery === "box") return officePrice;
  return DELIVERY_METHODS.find((d) => d.id === delivery)?.price ?? officePrice;
}

export const ORDER_STATUS_LABELS: Record<string, string> = {
  new: "Нова",
  confirmed: "Потвърдена",
  shipped: "Изпратена",
  delivered: "Доставена",
  cancelled: "Отказана",
};

/** The status as it reads for an order taken from the shop: nothing is sent or delivered, it waits in the shop and is taken. */
export function orderStatusLabel(status: string, delivery?: string | null) {
  // Not a status of its own: a new order whose card payment has not come yet (shownStatus in lib/stripe.ts).
  if (status === "awaiting") return "Чака плащане";
  if (delivery === "store" && status === "shipped") return "Чака в магазина";
  if (delivery === "store" && status === "delivered") return "Взета";
  return ORDER_STATUS_LABELS[status] ?? status;
}

/** Flag stripes for the "by origin" tabs; `vertical` for flags striped side by side. */
export const ORIGIN_FLAGS: Record<string, { stripes: string[]; vertical?: boolean }> = {
  IT: { stripes: ["#1B8A4B", "#FFFFFF", "#D63A1F"], vertical: true },
  FR: { stripes: ["#1F3F99", "#FFFFFF", "#D63A2F"], vertical: true },
  GR: { stripes: ["#1F6FB5", "#FFFFFF", "#1F6FB5", "#FFFFFF", "#1F6FB5"] },
  BG: { stripes: ["#FFFFFF", "#00966E", "#D62612"] },
  DE: { stripes: ["#111111", "#DD0000", "#FFCE00"] },
  RO: { stripes: ["#002B7F", "#FCD116", "#CE1126"], vertical: true },
  BE: { stripes: ["#111111", "#FDDA24", "#EF3340"], vertical: true },
  IE: { stripes: ["#169B62", "#FFFFFF", "#FF883E"], vertical: true },
  PL: { stripes: ["#FFFFFF", "#DC143C"] },
  NL: { stripes: ["#AE1C28", "#FFFFFF", "#21468B"] },
  AT: { stripes: ["#C8102E", "#FFFFFF", "#C8102E"] },
  HU: { stripes: ["#CE2939", "#FFFFFF", "#477050"] },
  ES: { stripes: ["#AA151B", "#F1BF00", "#F1BF00", "#AA151B"] },
};

/** Background / ink pairs for category tiles and pack illustrations. */
export const TONES: Record<string, { bg: string; ink: string; deep: string }> = {
  butter: { bg: "#FFE7A0", ink: "#4A3500", deep: "#F5C73D" },
  mint: { bg: "#CDEBD3", ink: "#0F3D26", deep: "#7CC796" },
  sky: { bg: "#CDE5F6", ink: "#0C3350", deep: "#7DB9E3" },
  peach: { bg: "#FFD6BF", ink: "#5A2408", deep: "#F59A68" },
  lilac: { bg: "#E2D8F7", ink: "#2F1F5C", deep: "#A891E0" },
  rose: { bg: "#FAD3DB", ink: "#5C1226", deep: "#EE8CA1" },
  lime: { bg: "#DDF27A", ink: "#2A3A00", deep: "#B4D334" },
  tomato: { bg: "#FFCDBE", ink: "#5E1404", deep: "#F0532D" },
  cream: { bg: "#F1EDE2", ink: "#14261C", deep: "#D9D2BF" },
};
