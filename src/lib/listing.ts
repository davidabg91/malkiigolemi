export const SORTS = {
  // The default: the admin's own arrangement where there is one, otherwise the newest first.
  popular: "Най-нови",
  "price-asc": "Цена: ниска към висока",
  "price-desc": "Цена: висока към ниска",
  discount: "Най-голяма отстъпка",
  name: "Име (А–Я)",
} as const;
export type SortKey = keyof typeof SORTS;

/** How many products of a list come at a time: with the page, and then each time the customer nears the end. */
export const PER_PAGE = 24;
/** The most that is asked for in one go, when a list that was already long is brought up to date. */
export const MOST_AT_ONCE = PER_PAGE * 20;

/**
 * The largest photo the admin may choose. Vercel rejects request bodies over 4.5 MB, so anything bigger
 * than that is made smaller in the browser before it is sent (see shrink-image.ts).
 */
export const MAX_IMAGE_MB = 10;
/** The largest photo the server takes: what fits in one request next to the rest of the form. */
export const MAX_UPLOAD_MB = 4;

/** How many photos a product can have, the main one included. */
export const MAX_PHOTOS = 10;

export const PACKS = {
  bag: "Плик / пакет",
  bottle: "Бутилка",
  jar: "Буркан",
  can: "Консерва / кен",
  box: "Кутия",
  carton: "Картонена опаковка",
  tin: "Тенекия",
  bar: "Блокче",
  pack: "Мека опаковка",
  roll: "Рула",
  tube: "Туба",
  spray: "Спрей",
  jug: "Туба с дръжка",
  pump: "Помпа",
} as const;
export type PackKind = keyof typeof PACKS;
