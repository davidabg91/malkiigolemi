import { lineName } from "./product-colors";

/**
 * How heavy the goods of an order are, read from what the shop itself wrote about them: „Кафе на зърна … – 1 кг“
 * in the title, or „Разфасовка: 1 кг“ on a line of the description. Nothing is guessed: a product without a
 * written weight has none. A liquid sold by the litre counts a kilogram for each one (the shop's decision
 * 2026-12-29); the litres of a pot or a box are only what fits in it, so those do not count.
 */

/** Grams of one amount, or null when the number is not a weight: „3 г.“ is an age, „2027 г.“ a year. */
function toGrams(number: string, unit: string): number | null {
  const value = Number(number.replace(",", "."));
  const kilos = /^(кг|kg|кило|л|l)/iu.test(unit);
  if (/^г$/iu.test(unit) && (value < 20 || (Number.isInteger(value) && value >= 1900 && value <= 2100))) return null;
  const grams = Math.round(kilos ? value * 1000 : value);
  return grams > 0 && grams <= 200_000 ? grams : null;
}

const WEIGHT = "килограм(?:а|ма)?|кг|kg|грама|грам|гр|г|gr|g";
const LITRES = "литър|литр[аи]|л|l|милилитр[аи]|милилитър|мл|ml";
/** After the unit: no more letters, and no „/м²“, which is how thick a towel or a sheet is. */
const END = "(?![\\p{L}\\d])(?!\\.?\\s*\\/\\s*(?:кв|м|m|sq))";
/** „2 х 500 г“, „12 бр x 415 г“ before the weight, „500 г х 2“ after it. */
const amount = (unit: string) => `(?:(\\d{1,3})\\s*(?:бр\\.?|броя)?\\s*[xх×*]\\s*)?(\\d+(?:[.,]\\d+)?)\\s*(${unit})${END}(?:\\.?\\s*[xх×*]\\s*(\\d{1,3})(?![\\d.,]|\\s*(?:см|мм|м|cm|mm|m)(?!\\p{L})))?`;

/**
 * Not the product's own weight when the number continues another one („5-10 кг“, „1/2 кг“) or follows a word that
 * makes it a limit or a measure („до 100 кг“, „за кучета над 25 кг“, „на 100 г“).
 */
const NOT_BEFORE = "(?<![\\d.,]|\\d\\s?\\/\\s?|\\d[-–—+]|(?<!\\p{L})(?:до|от|над|под|за|на|по|max|макс\\.?)\\s+)";

const inTitle = (unit: string) => new RegExp(NOT_BEFORE + amount(unit), "giu");
const WEIGHT_IN_TITLE = inTitle(WEIGHT);
const LITRES_IN_TITLE = inTitle(LITRES);

const pieces = (m: RegExpMatchArray, from: number) => {
  const grams = toGrams(m[from + 1], m[from + 2]);
  return grams === null ? null : grams * Number(m[from] ?? 1) * Number(m[from + 3] ?? 1);
};

/** The one weight in a title or a chosen variant; "several" when it names different ones („5 кг / 10 кг“). */
function amountInTitle(text: string, pattern: RegExp): number | "several" | null {
  const found = new Set([...text.matchAll(pattern)].map((m) => pieces(m, 1)).filter((g): g is number => g !== null));
  return found.size > 1 ? "several" : ([...found][0] ?? null);
}

/** „* Разфасовка: 1 кг.“, „Тегло: около 3,65 кг“: the label starts its line, so „Максимално тегло: 100 кг“ is not one. */
const labelled = (unit: string) => new RegExp(
  "(?:^|[^\\p{L}\\p{N}\\s])[ \\t]*((?:общо|нетно|бруто|брутно)?\\s*тегло|нето|разфасовка|опаковка|количество|грамаж)" +
    "(?:\\s+на\\s+(?:продукта|пакета|опаковката|комплекта|пратката))?(?:\\s*\\([^)\\n]{0,30}\\))?\\s*[:–—-]?\\s*(?:(?:около|приблизително|ок\\.|~|≈)\\s*)?" +
    amount(unit),
  "gimu",
);
const LABELLED_WEIGHT = labelled(WEIGHT);
const LABELLED_LITRES = labelled(LITRES);

function amountInDescription(text: string, pattern: RegExp, isSet: boolean): number | null {
  const found = [...text.matchAll(pattern)].flatMap((m) => {
    const grams = pieces(m, 2);
    return grams === null ? [] : [{ label: m[1].toLocaleLowerCase("bg").trim(), grams }];
  });
  const whole = found.find((f) => f.label.startsWith("общо"));
  if (whole) return whole.grams;
  if (new Set(found.map((f) => f.grams)).size <= 1) return found[0]?.grams ?? null;
  // A set that lists what each of its pieces weighs (three suitcases) weighs them all together.
  return isSet && found.every((f) => f.label.endsWith("тегло")) ? found.reduce((a, f) => a + f.grams, 0) : null;
}

/** Things whose litres are what fits in them, by how their names start. */
const VESSEL = new RegExp(
  "(?<!\\p{L})(?:(?:термо)?чаш|кан[аи](?!\\p{L})|канич|канче|кути|буркан|тенджер|тиган|касерол|тав[аи](?!\\p{L})|тавичк|форм[аи](?!\\p{L})|формичк|леген|купа(?!\\p{L})|купи|купич|контейнер|органайзер|" +
    "дозатор|диспенс|бутилк|шише|манерк|термос|шейкър|биберон|джезве|чайни|гарафа|гарафи|декантер|ваз[аи](?!\\p{L})|сакси|кош|кофа|кофи|кофич|чант|раниц|куфар|торб|чувал|плик|поилк|хранилк|пръскачк|пулверизатор|" +
    "съд(?:ове)?(?!\\p{L})|шкаф|хладилн|фритюрник|мултикукър|блендер|миксер|кафеварк|кафемашин|пароварк|фурн|овлажнител|дифуз|прахосмукачк|аквариум|басейн|барел|бидон)",
  "iu",
);

/**
 * Whether the product is a pot, a cup or a box: the word names the thing itself („Леген за месене“, „Комплект от 12
 * бурканчета“), not what comes after „за“ or „с“ („Препарат за чаши“, „Течен сапун с дозатор“).
 */
const isVessel = (title: string) =>
  title.split(/\s[–—-]\s|[,;:+|]\s*/u).some((part) =>
    VESSEL.test(
      part
        .replace(/(комплект|сет|набор)\s+от\s+/iu, "$1 ")
        .split(/(?<!\p{L})(?:за|с|със|в|във|от|на|против|без|при|до)(?!\p{L})/iu)[0],
    ),
  );

export type WeighedLine = {
  /** As written on the order, with the size or unit after the product's name. */
  name: string;
  qty: number;
  /** The variant the customer chose; when it has a weight of its own („10 кг“), that one counts. */
  color?: string | null;
  /** The product as it is in the shop now; null when it is not from the shop or was deleted. */
  product?: { name: string; description: string } | null;
};

/** What one piece weighs, in grams, or null when it is not written anywhere. A written weight goes before the litres. */
export function pieceWeight(line: Omit<WeighedLine, "qty">): number | null {
  const names = [line.name, line.product?.name].filter((n) => n != null);
  const isLiquid = !names.some(isVessel);
  const isSet = /комплект|сет(?!\p{L})/iu.test(line.product?.name ?? "");
  const inTitles = (titles: (string | null | undefined)[], pattern: RegExp) => {
    for (const title of titles) {
      const grams = title ? amountInTitle(title, pattern) : null;
      if (grams !== null) return grams;
    }
    return null;
  };
  const inDescription = (pattern: RegExp) => (line.product ? amountInDescription(line.product.description, pattern, isSet) : null);
  const grams =
    inTitles([line.color], WEIGHT_IN_TITLE) ??
    (isLiquid ? inTitles([line.color], LITRES_IN_TITLE) : null) ??
    inTitles(names, WEIGHT_IN_TITLE) ??
    inDescription(LABELLED_WEIGHT) ??
    (isLiquid ? (inTitles(names, LITRES_IN_TITLE) ?? inDescription(LABELLED_LITRES)) : null);
  // Different amounts and no telling which one was bought: better none than the wrong one.
  return grams === "several" ? null : grams;
}

export type OrderWeight = {
  /** Kilograms of everything with a written weight; 0 when nothing has one. */
  known: number;
  lines: { name: string; qty: number; grams: number }[];
  /** The products no weight is written for. */
  unknown: string[];
};

export function orderWeight(items: WeighedLine[]): OrderWeight {
  const lines: OrderWeight["lines"] = [];
  const unknown: string[] = [];
  for (const i of items) {
    if (i.qty <= 0) continue;
    const grams = pieceWeight(i);
    if (grams === null) unknown.push(lineName(i.name, i.color));
    else lines.push({ name: lineName(i.name, i.color), qty: i.qty, grams });
  }
  return { known: Math.round(lines.reduce((a, l) => a + l.qty * l.grams, 0) / 10) / 100, lines, unknown };
}

/** Kilograms added to the goods of every parcel for the box and what the goods are packed in (the shop's decision 2026-12-28). */
export const PACKING_KG = 1;

/** Kilograms the goods count as: what is written on them, but not less than the shop's usual weight when some have none written. */
export const goodsWeight = (weight: OrderWeight, usual: number) => (weight.unknown.length > 0 ? Math.max(usual, weight.known) : weight.known);

/** Kilograms to start a waybill with, and to ask the courier's price for: the goods and their packing, never under the usual weight. */
export const parcelWeight = (weight: OrderWeight, usual: number) => Math.max(usual, Math.round((goodsWeight(weight, usual) + PACKING_KG) * 100) / 100);
