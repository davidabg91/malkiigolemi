/**
 * Product names and descriptions as search engines, Google Shopping and shared links should read them. In the shop
 * the admin writes them as for the Facebook group: „🍳 ТИГАН УОК ARINA!“, „💶 Цена: 14,99 €“. Google shows such
 * titles badly and refuses capitals, emoji and typed-in prices in its shopping feed, so they are tidied here,
 * on the way out. Nothing in the database or on the product cards is changed.
 */

const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\uFE0F\u200D\u20E3]+/gu;

/** Without emoji and the marks of a chat (**bold**, "\!"). An emoji between two words stood for a dash. */
export function plainText(text: string) {
  return text
    .replace(/\\([!-/:-@[-`{-~])/g, "$1")
    .replace(/\*\*/g, "")
    .replace(EMOJI, " ")
    .replace(/[ \t]+/g, " ");
}

/** Names that keep their capital when a shouted name is written in small letters. */
const PROPER: [RegExp, string][] = [
  [/мини и мики маус/g, "Мини и Мики Маус"],
  [/мики маус/g, "Мики Маус"],
  [/мини маус/g, "Мини Маус"],
  [/(?<!\p{L})(коледа|вега|стич|спайдърмен|нова година)(?!\p{L})/gu, "$1"],
];
const capital = (s: string) => s.charAt(0).toLocaleUpperCase("bg") + s.slice(1);

/** „ТИГАН УОК ARINA“ → „Тиган уок ARINA“. Latin words stay as they are: they are brands and models. */
function calm(name: string) {
  const words = name.match(/\p{Script=Cyrillic}{2,}/gu) ?? [];
  const loud = words.filter((w) => w === w.toLocaleUpperCase("bg"));
  if (loud.length === 0) return name;
  const all = loud.length > words.length / 2;
  let out = name.replace(/\p{Script=Cyrillic}+/gu, (w) =>
    w === w.toLocaleUpperCase("bg") && (all || w.length >= 4) ? w.toLocaleLowerCase("bg") : w,
  );
  if (all) for (const [find, put] of PROPER) out = out.replace(find, (m) => (put === "$1" ? capital(m) : put));
  // The first letter, and the first one in quotes: „Думи“.
  return out.replace(/^([^\p{L}]*)(\p{L})/u, (_, a: string, b: string) => a + b.toLocaleUpperCase("bg")).replace(/„(\p{L})/gu, (_, b: string) => `„${b.toLocaleUpperCase("bg")}`);
}

const LATIN_UNITS: [RegExp, string][] = [
  [/(\d)\s*ml(?![\p{L}])/giu, "$1 мл"],
  [/(\d)\s*kg(?![\p{L}])/giu, "$1 кг"],
  [/(\d)\s*(?:gr|g)(?![\p{L}])/giu, "$1 г"],
  [/(\d)(мл|л|кг|г|бр)(?![\p{L}])/giu, "$1 $2"],
];
const spacedUnits = (text: string) => LATIN_UNITS.reduce((s, [a, b]) => s.replace(a, b), text);

/** The product's name, tidy: no emoji, no shouting, no spare signs at the ends. */
export function tidyName(name: string) {
  const tidy = spacedUnits(calm(plainText(name)))
    .replace(/\s+/g, " ")
    .replace(/\s+([,.!?])/g, "$1")
    .replace(/!+/g, "")
    .replace(/^[\s\-–—,.:*]+|[\s\-–—,.:*]+$/g, "")
    .trim();
  // A small first letter in a brand of its own ("iHunt") is meant.
  return /^\p{Script=Cyrillic}/u.test(tidy) ? capital(tidy) : tidy;
}

/** Every "750 мл", "1.1 ЛИТРА", "10kg", "80 капсули" in a text, in one measure each: ["мл750"], ["г10000"]… */
function amounts(text: string) {
  const found = text.toLocaleLowerCase("bg").matchAll(/(\d+(?:[.,]\d+)?)\s*(мл|ml|литр[аи]|литър|л|l|кг|kg|гр|г|gr|g|броя|брой|бр|капсули|таблетки|pcs)(?![\p{L}])/gu);
  return [...found].map(([, n, u]) => {
    const value = Number(n.replace(",", "."));
    if (/^(мл|ml)$/.test(u)) return `мл${value}`;
    if (/^(л|l|литр|литър)/.test(u)) return `мл${Math.round(value * 1000)}`;
    if (/^(кг|kg)$/.test(u)) return `г${Math.round(value * 1000)}`;
    if (/^(г|гр|g|gr)$/.test(u)) return `г${value}`;
    return `бр${value}`;
  });
}

/** The size or weight, when it says something the name does not: "" for "1 бр" or for "750мл" after „… 750 мл“. */
export function extraUnit(name: string, unit: string) {
  const tidy = spacedUnits(plainText(unit))
    .replace(/(размери?|вместимост)\s*:\s*/giu, "")
    .replace(/\s+/g, " ")
    .replace(/\s+,/g, ",")
    .replace(/^[\s/,.]+|[\s/,.]+$/g, "")
    .trim();
  if (!tidy || /^1\s*бр$/i.test(tidy)) return "";
  if (name.toLocaleLowerCase("bg").includes(tidy.toLocaleLowerCase("bg"))) return "";
  const inUnit = amounts(tidy);
  const inName = new Set(amounts(name));
  return inUnit.length > 0 && inUnit.every((a) => inName.has(a)) ? "" : tidy;
}

/** About as much of a title as Google shows. */
export const TITLE_LENGTH = 65;

/** A long name cut where one of its parts ends („… 15 кг – 3 разновидности. 27% месо“), never in the middle of a word. */
export function shortTitle(title: string, max = TITLE_LENGTH) {
  if (title.length <= max) return title;
  const short = cutTitle(title, max);
  // The size or weight is half of what people search for, so it stays when the cut took it away.
  const lost = /\d+(?:[.,]\d+)?\s*(?:мл|л|кг|г|бр)(?![\p{L}])/iu.exec(title.slice(short.length))?.[0];
  return lost && amounts(short).length === 0 && short.length + lost.length < max + 8 ? `${short} ${lost}` : short;
}

function cutTitle(title: string, max: number) {
  let end = 0;
  // A comma inside a number ("12,5 см") ends nothing, and neither does a full stop after "бр".
  for (const m of title.matchAll(/ [–—-] |, |\. /g)) if (m.index <= max) end = m.index;
  if (end >= 25) return title.slice(0, end);
  const cut = title.slice(0, max);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), 25)).replace(/[\s\-–—,.:]+$/, "").replace(/( (?:за|с|със|и|на|от|до|в|във|при|без))+$/iu, "");
}

const MONEY = String.raw`\d+(?:[.,]\d+)?\s*(?:€|евро|eur|лв\.?|лева)`;
const PRICE_LINE = new RegExp(String.raw`^(?:(?:промо|нова|стара)?\s*цена\s*[:\-–—]?\s*)?(?:само\s+)?${MONEY}\s*[!.]*$`, "iu");
const DELIVERY_LINE = /^безплатна\s+доставка(?:\s+(?:с|със|до|чрез)\s+[\p{L}\d\s]{2,30})?\s*[!.]*$/iu;

/**
 * A description without the lines that only state a price or promise free delivery („💶 Цена: 14,99 €“,
 * „🚚 БЕЗПЛАТНА ДОСТАВКА С BOXNOW!“). The shop writes both itself from the product's own settings; the typed ones stay
 * behind when the price changes, and then the page promises two different prices.
 */
export function withoutPriceLines(description: string) {
  return description
    .split(/\r?\n/)
    .filter((line) => {
      const bare = plainText(line).replace(/^[\s*•\-–—]+|\s+$/g, "").trim();
      return !bare || !(PRICE_LINE.test(bare) || DELIVERY_LINE.test(bare));
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** A description in one line for a search result: no emoji, no prices, and not beginning with the name again. */
export function descriptionLine(description: string, name: string) {
  const same = (s: string) => s.toLocaleLowerCase("bg").replace(/[^\p{L}\d]+/gu, "");
  const lines = plainText(withoutPriceLines(description))
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s*•\-]+/, "").replace(/\s+/g, " ").replace(/ ([,.!?;:])/g, "$1").trim())
    .filter((l) => /[\p{L}\d]/u.test(l));
  // The name, and the supplier's number, on lines of their own at the top.
  while (lines.length > 1 && (same(lines[0]) === same(plainText(name)) || /^ID \d+$/i.test(lines[0]))) lines.shift();
  // A list was one thing to a line; in one line its items need something between them.
  return lines.map((l, i) => (i === lines.length - 1 || /[.,!?:;…–-]$/.test(l) ? l : `${l}.`)).join(" ");
}

/** „5–7 работни дни“, „7 дни“, „до 30 дни“ in calendar days; null for a text that names no days. */
export function deliveryDays(text: string | null | undefined): { min: number; max: number } | null {
  const m = /(?:(\d+)\s*[-–—]\s*)?(\d+)\s*(работни\s+)?(дни|ден|седмиц)/iu.exec(text ?? "");
  if (!m) return null;
  const week = /седмиц/i.test(m[4]);
  const calendar = (n: number) => (week ? n * 7 : m[3] ? Math.ceil((n * 7) / 5) : n);
  const max = calendar(Number(m[2]));
  if (!max || max > 365) return null;
  return { min: Math.min(m[1] ? calendar(Number(m[1])) : /до\s+\d/i.test(text ?? "") ? 1 : max, max), max };
}
