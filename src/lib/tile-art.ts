/**
 * Ready-made illustrations for the category tiles on the home page. A category's `tile` is one of these
 * keys, "auto" (photos of its own newest products), or the address of a picture the admin uploaded.
 *
 * Each is one picture with a clear background: products standing side by side on the tile's "table", their
 * shadows included.
 */
export const TILE_PRESETS: Record<string, string> = {
  kozmetika: "/tiles/kozmetika.webp",
  igrachki: "/tiles/igrachki.webp",
  parfyumi: "/tiles/parfyumi.webp",
  "pochistvane-i-prane": "/tiles/prane.webp",
  "bebe-i-dete": "/tiles/bebe.webp",
  "dom-i-ofis": "/tiles/dom.webp",
  "kafe-i-chai": "/tiles/kafe.webp",
  napitki: "/tiles/napitki.webp",
  hrani: "/tiles/hrani.webp",
};

/** Names of the illustrations, as the admin sees them. */
export const TILE_PRESET_LABELS: Record<string, string> = {
  kozmetika: "Козметика",
  igrachki: "Играчки",
  parfyumi: "Парфюми",
  "pochistvane-i-prane": "Пране и почистване",
  "bebe-i-dete": "Бебе и дете",
  "dom-i-ofis": "Дом и офис",
  "kafe-i-chai": "Кафе и чай",
  napitki: "Напитки",
  hrani: "Храни",
};

export const TILE_AUTO = "auto";
/** Whether a category's `tile` is an uploaded picture rather than a key. */
export const isTileImage = (tile: string | null | undefined): tile is string => Boolean(tile && (tile.startsWith("/") || tile.startsWith("https://")));
