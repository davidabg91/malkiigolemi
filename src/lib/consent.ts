/**
 * The visitor's answer to the cookie banner: "1" when they allow advertising cookies (the Meta pixel),
 * "0" when they refused. No cookie means they have not answered yet. Read in the browser and on the server.
 */
export const CONSENT_COOKIE = "mg_consent";

/** Six months, then the banner asks again. */
export const CONSENT_MAX_AGE = 60 * 60 * 24 * 182;

/** The Meta pixel's number from Events Manager; without it the shop loads no pixel and shows no banner. */
export const META_PIXEL_ID = (process.env.NEXT_PUBLIC_META_PIXEL_ID ?? "").trim();

/** The id a product goes by in the Facebook catalogue (feed/facebook.xml) and in every pixel event. */
export const adContentId = (p: { sku?: string | null; id?: number | null; productId?: number | null }) =>
  p.sku?.trim() || String(p.id ?? p.productId ?? "");

/** The same purchase from the browser and from the server carries this id, so Meta counts it once. */
export const purchaseEventId = (number: string) => `order-${number}`;
