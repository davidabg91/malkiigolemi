/**
 * Works out how many pieces a comment under a Facebook group post asks for: "2 бр", "един комплект", "за мен",
 * and which of the product's colours or sizes it names ("1 бр голяма").
 * Used when the browser extension's comments arrive (lib/fb-ingest.ts) and when they go into orders (lib/fb-orders.ts).
 */

const WORD_NUMBERS: Record<string, number> = {
  един: 1, една: 1, едно: 1,
  два: 2, две: 2,
  три: 3, четири: 4, пет: 5, шест: 6, седем: 7, осем: 8, девет: 9, десет: 10,
};
const UNIT = "(?:бр\\.?|броя|брой|бройки|бройка|комплекта|комплект|к-та|к-кт|к-т|пакета|пакет|кутии|кутия|опаковки|опаковка|чифта|чифт|кг|kg|br|pcs?)";
/** Units of a size, which is never a number of pieces. */
const MEASURE = "(?:см|cm|мм|mm|мл|ml|литра|литър|л|грама|гр|г|инча)";
const WORDS = Object.keys(WORD_NUMBERS).join("|");
/** Not inside a longer word: JavaScript's \b knows only Latin letters. */
const START = "(?:^|[^а-яa-z\\d])";
const END = "(?![а-яa-z\\d])";
/** What people write to say they want it. */
const WANT = /(за мен|искам|и аз|аз също|запиши|запази|запазете|резервирай|поръчвам|вземам|взимам|желая)/;

/**
 * How many items a single comment asks for. `qty` 0 means it does not look like an order (a question, "благодаря");
 * `sure` false means the number was guessed and a person should look.
 */
export function quantityOf(comment: string, choice: string | null = null): { qty: number; sure: boolean } {
  const named = choice != null;
  // "1' бр" is "1 бр" with a slip of the finger.
  let text = comment.toLowerCase().replace(/\s+/g, " ").replace(/(\d)['’`"]+/g, "$1").trim();
  if (!text) return { qty: 0, sure: false };
  // A size is not a number of pieces: "120 x 160", "26 см", "500 мл".
  text = text
    .replace(new RegExp(`\\d{2,}\\s*(?:[xх×*/]|на)\\s*\\d{2,}(?:\\s*${MEASURE}${END})?`, "g"), " ")
    .replace(new RegExp(`\\d+(?:[.,]\\d+)?\\s*${MEASURE}${END}`, "g"), " ");
  // Neither is a number in the name of the variant the comment asks for ("Размер 42"), unless pieces follow it ("2 бр").
  for (const n of new Set(choice?.match(/\d+/g) ?? [])) text = text.replace(new RegExp(`(^|[^а-яa-z\\d])${n}(?![а-яa-z\\d])(?!\\s*${UNIT}${END})`, "g"), "$1 ");
  text = text.replace(/\s+/g, " ").trim();
  // Nothing but the variant: "42", "26 см".
  if (!text) return { qty: named ? 1 : 0, sure: false };
  const wordCount = text.split(/[^\p{L}\p{N}]+/u).filter(Boolean).length;
  // "комплект от 4 бр" may mean one set or four pieces: let the shop check.
  const ambiguous = /комплект/.test(text) && /\d/.test(text) && !/\d+\s*комплект/.test(text);
  // More than one thing in one comment: "от двете по 1", "2 бр 100л и 2 бр 24л", "1 голяма и 2 малки".
  const several =
    new RegExp(`${START}по\\s*(?:\\d|(?:${WORDS})${END})`).test(text) ||
    new RegExp(`${START}(?:двете|двата|трите|всички|всичките|всеки|всяка|всяко)${END}`).test(text) ||
    (text.match(new RegExp(`(?:\\d{1,2}|${START}(?:${WORDS}))\\s*${UNIT}${END}`, "g"))?.length ?? 0) > 1 ||
    // "1 голяма и 2 малки": a second number after "и" or a comma. With one number in all ("може ли, един син") it is one thing.
    ((text.match(new RegExp(`${START}(?:\\d{1,2}|${WORDS})${END}`, "g"))?.length ?? 0) > 1 && new RegExp(`(?:\\sи|,)\\s*(?:\\d{1,2}|(?:${WORDS}))${END}\\s*[а-яa-z]`).test(text));
  const sure = !several;

  // "2 бр", "5броя", "1-брой", "3 комплекта", "х2", "2x"
  const digitUnit = text.match(new RegExp(`(\\d{1,2})[\\s\\-–]*${UNIT}${END}`, "i")) ?? text.match(/(?:^|\s)[xх]\s*(\d{1,2})(?!\d)|(\d{1,2})\s*[xх](?![а-яa-z])/i);
  if (digitUnit) return { qty: Math.max(1, Number(digitUnit[1] ?? digitUnit[2])), sure: sure && !ambiguous };

  // "два броя", "един комплект"
  const wordUnit = text.match(new RegExp(`(?:^|\\s)(${WORDS})[\\s\\-–]+${UNIT}`, "i"));
  if (wordUnit) return { qty: WORD_NUMBERS[wordUnit[1]] ?? 1, sure };

  // "+1", "+", "+ 2 за мен"
  const plus = text.match(/^\++\s*(\d{1,2})?(?=$|[\s!.,])/);
  if (plus) return { qty: Math.max(1, Number(plus[1] ?? 1)), sure };

  // "искам 1 за подарък", "вземам 2"
  const verbNumber = text.match(/(?:искам|вземам|взимам|запази(?:те)?(?: ми)?|резервирай|поръчвам|желая)\s+(\d{1,2})(?!\d)/);
  if (verbNumber) return { qty: Math.max(1, Number(verbNumber[1])), sure };

  // A bare number: "3", "2 моля", "1 за мен"
  const bare = text.match(/^(\d{1,2})(?:\s|$|[!.,])/);
  if (bare && Number(bare[1]) > 0) return { qty: Number(bare[1]), sure };

  // Questions are not orders, even when they mention a quantity word.
  if (/\?\s*$/.test(text) && !/за мен/.test(text)) return { qty: 0, sure: false };

  // "един за мен", "две моля", "три"
  const bareWord = text.match(new RegExp(`^(${WORDS})(?:\\s+(?:за|моля|и за|също)(?:\\s|$)|\\s*$|[!.,])`));
  if (bareWord) return { qty: WORD_NUMBERS[bareWord[1]] ?? 1, sure };

  if (WANT.test(text)) {
    // "Може ли и за мен едно", "И аз искам две", "искам и аз 2": one number next to the wish.
    const numbers = [...text.matchAll(new RegExp(`${START}(\\d{1,2}|${WORDS})(?=$|[\\s!.,)?])`, "g"))].map((m) => WORD_NUMBERS[m[1]] ?? Number(m[1]));
    if (numbers.length === 1 && numbers[0] > 0) return { qty: numbers[0], sure };
    // Nothing but the wish: "за мен", "и аз", "може ли и за мен" is one piece.
    const plain = text.replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
    const justMe = /^(?:може ли |а |и )*(?:за мен|аз също|и аз|мен също|запиши(?:те)? ме|запази(?:те)? ми|запази(?:те)? и за мен)(?: (?:също|моля|благодаря|ако може|ако има|и аз))*$/.test(plain);
    // "Искам синия": the wish and which one is enough for one piece.
    return { qty: 1, sure: justMe || new RegExp(`${START}(?:бр|брой)${END}`).test(text) || (named && sure) };
  }

  // "Една зелена правоъгълна", "два сини": a number and what it is of. Sure only when it names one of the variants.
  const lead = text.match(new RegExp(`^(${WORDS})\\s+[а-яa-z]`));
  if (lead && wordCount <= 6) return { qty: WORD_NUMBERS[lead[1]] ?? 1, sure: sure && named };
  // Only the variant, in a word or two ("Синя", "Уок с капак"): one piece, for a person to confirm.
  if (named && wordCount <= 3) return { qty: 1, sure: false };
  return { qty: 0, sure: false };
}

/** The words of a text, lower-cased, with one space between them and around them: " и аз коледа ". */
const spaced = (s: string) => ` ${s.toLocaleLowerCase("bg").split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(" ")} `;

/**
 * Whether the comment has one of the words the shop said are never an order ("Коледа" under a giveaway post), as
 * a whole word and in any case: "КОЛЕДА", "коледа!!!", "#Коледа за мен".
 */
export function hasSkipWord(comment: string, words: readonly string[]): boolean {
  const text = spaced(comment);
  return words.some((w) => spaced(w).trim() !== "" && text.includes(spaced(w)));
}

/** The admin's field of such words (commas or new lines between them), tidied and kept once. */
export function parseSkipWords(raw: string): string[] {
  const out: string[] = [];
  for (const part of raw.split(/[,;\n]/)) {
    const word = spaced(part).trim().slice(0, 40);
    if (word && !out.includes(word)) out.push(word);
    if (out.length === 30) break;
  }
  return out;
}

/** An amount in euro: "14,99 €", "5€", "14.99 евро", "€ 10". */
const EURO = /(\d{1,5}(?:[.,]\d{1,2})?)\s*(?:€|евро|eur\b|euro\b)|€\s*(\d{1,5}(?:[.,]\d{1,2})?)/gi;
/** Words before an amount that is not the price of a piece: the old price, a delivery threshold. */
const NOT_THE_PRICE = /(вместо|преди|стара\s+цена|редовна\s+цена|над|доставка|куриер|отстъпка|спестяваш)\s*[:\-–]?\s*$/i;

/**
 * The price per piece a group post states ("Цена: 14,99 €", "ЦЕНА: 14,99 € / БРОЙ", "14,99 € / 1 бр."), in euro
 * cents. Null when it states none, or several different ones (a post with two sizes at 5 € and 7 €): a person
 * types that in.
 */
export function priceInPost(text: string | null | undefined): number | null {
  if (!text) return null;
  const found = new Set(pricesIn(text).map((p) => p.cents));
  return found.size === 1 ? [...found][0] : null;
}

/** The amounts in a piece of text that are a price, with where they stand. */
function pricesIn(text: string) {
  const out: { cents: number; start: number; end: number }[] = [];
  for (const m of text.matchAll(EURO)) {
    const start = m.index ?? 0;
    if (NOT_THE_PRICE.test(text.slice(Math.max(0, start - 25), start))) continue;
    const cents = Math.round(Number((m[1] ?? m[2]).replace(",", ".")) * 100);
    if (cents > 0) out.push({ cents, start, end: start + m[0].length });
  }
  return out;
}

export type PostVariant = { name: string; price: number };

/** What is left of a line once the price and the words around it are gone: the name of what it sells. */
function variantName(line: string) {
  const name = line
    .replace(/налични?\s+(?:\d+\s*(?:бр\.?|броя)?|няколко\s+\p{L}+)/giu, " ")
    .replace(/(?:^|\s)(?:цена|цени)\s*[:\-–]?/giu, " ")
    .replace(/\/\s*(?:бр\.?|брой|1\s*бр\.?)\s*$/iu, " ")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.)]+$/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  return /[\p{L}\p{N}]{2,}/u.test(name) ? name.slice(0, 30).trim() : "";
}

/**
 * A post that sells several things, each at its own price, one per line ("120 × 160 см / 5€", "150 × 220 см / 7€",
 * and a "Цена: 10€" under a heading "🍫 бонбони Celebrations – 500 г"). A price on a line of its own belongs to
 * the first line of its block (after the title or the previous price). Empty unless it finds at least two with
 * different names, so a post with one price keeps using `priceInPost`.
 */
export function variantsInPost(text: string | null | undefined): PostVariant[] {
  if (!text) return [];
  const lines = text.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const out: PostVariant[] = [];
  let blockStart = 1;
  for (let i = 0; i < lines.length; i++) {
    const prices = pricesIn(lines[i]);
    if (prices.length === 0) continue;
    if (prices.length > 1) return [];
    const { cents, start, end } = prices[0];
    let name = variantName(lines[i].slice(0, start) + " " + lines[i].slice(end));
    if (!name) {
      const head = lines.slice(Math.max(blockStart, 1), i).find((l) => variantName(l));
      name = head ? variantName(head) : "";
    }
    blockStart = i + 1;
    if (!name) return [];
    out.push({ name: name[0].toLocaleUpperCase("bg") + name.slice(1), price: cents });
  }
  const names = new Set(out.map((v) => lower(v.name)));
  return out.length >= 2 && names.size === out.length ? out : [];
}

export type StatedPrice = { price: number | null; options: string[]; optionPrices: (number | null)[] };

/** What a post without a product from the site sells for, as its text says: several things at their own prices, or one price. */
export function statedInPost(text: string | null | undefined): StatedPrice | null {
  const variants = variantsInPost(text);
  if (variants.length > 0) return { price: null, options: variants.map((v) => v.name), optionPrices: variants.map((v) => v.price) };
  const price = priceInPost(text);
  return price != null ? { price, options: [], optionPrices: [] } : null;
}

/**
 * The admin's list of variants, one per line with an optional price after it ("150 × 220 см — 7 €", "Бонбони 10"),
 * or on one line with commas ("Цветно, Универсален"). Names are tidied, capitalised and kept once.
 */
export function parseVariantLines(raw: string): { options: string[]; optionPrices: (number | null)[] } {
  // A price is a sum after a dash, "=", ":" or "/", or a sum with "€" ("Бонбони 10 €"); "Размер 42" is a name.
  const PRICED = /^(.*?)\s*(?:[-–—=:/]\s*(\d{1,5}(?:[.,]\d{1,2})?)\s*(?:€|евро|eur)?|\s(\d{1,5}(?:[.,]\d{1,2})?)\s*(?:€|евро|eur))$/i;
  const rows = raw
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .flatMap((line) => (PRICED.test(line) ? [line] : line.split(/[,;]/)))
    .map((line) => line.trim())
    .filter(Boolean);
  const options: string[] = [];
  const optionPrices: (number | null)[] = [];
  for (const row of rows) {
    const m = row.match(PRICED);
    const priced = m && /[\p{L}\p{N}]/u.test(m[1]) ? m : null;
    const name = (priced ? priced[1] : row).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.)]+$/gu, "").slice(0, 30).trim();
    if (!name || options.some((o) => lower(o) === lower(name))) continue;
    options.push(name[0].toLocaleUpperCase("bg") + name.slice(1));
    optionPrices.push(priced ? Math.round(Number((priced[2] ?? priced[3]).replace(",", ".")) * 100) || null : null);
    if (options.length === 20) break;
  }
  return { options, optionPrices };
}

/** The list as the admin's field shows it: one variant per line, with its price. */
export const variantLines = (options: readonly string[], prices: readonly (number | null)[]) =>
  options.map((o, i) => (prices[i] != null ? `${o} — ${(prices[i]! / 100).toFixed(2).replace(".", ",")} €` : o)).join("\n");

const lower = (s: string) => s.toLocaleLowerCase("bg");
/** Letters and digits only, lower-cased: "120 / 160", "120 на 160", "120x160", "120 × 160" and "120/160" are the same. */
const bareText = (s: string) =>
  lower(s)
    .replace(/(\d)\s*(?:на|x|х|×|\*|\/|-)\s*(?=\d)/g, "$1")
    .replace(/[^\p{L}\p{N}]+/gu, "");
/** The numbers in a text, in order: "1бр 120/160" → 1, 120, 160. */
const numbersIn = (s: string) => (s.match(/\d+/g) ?? []).map(Number);
/** Whether `run` appears in `list` as consecutive numbers. */
const hasRun = (list: number[], run: number[]) => list.some((_, i) => run.every((n, j) => list[i + j] === n));

/**
 * The beginnings a one-word name has in its forms: "Голяма" → "голям" (голяма, голямата, голям), "Черен" →
 * "черен" and "черн" (черна, черно, черния), "Розов" → "розов" (розова). Never shorter than three letters.
 */
function stemsOf(name: string) {
  const word = lower(name);
  const noEnd = word.replace(/[аеиоуъюяй]+$/, "");
  const stems = new Set([noEnd.length >= 3 ? noEnd : word]);
  // The vowel that drops out of the other forms: черен → черна, светъл → светла.
  const dropped = noEnd.match(/^(.{2,})[еъ]([^аеиоуъюяй])$/);
  if (dropped) stems.add(dropped[1] + dropped[2]);
  return [...stems];
}

/**
 * The one colour or size of a product the comment names ("1 бр голяма" → "Голяма", "Мъжкият черен" → "Черен"),
 * or null when it names none of them, or more than one. Short names ("S", "XL") count only as a whole word.
 */
export function choiceIn(options: readonly string[], comment: string): string | null {
  const words = lower(comment).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const flat = bareText(comment);
  const numbers = numbersIn(lower(comment));
  const wordForms = (w: string) => stemsOf(w).some((stem) => words.some((c) => c.startsWith(stem) && c.length <= stem.length + 3));
  // Longer words of each name, so "бонбони" picks "Бонбони Celebrations – 500 г"; a word two names share tells nothing.
  const longWords = options.map((o) => lower(o).match(/\p{L}{4,}/gu) ?? []);
  const shared = new Set(longWords.flat().filter((w, i, all) => all.indexOf(w) !== i));
  const named = options.filter((option, index) => {
    const name = lower(option).trim();
    if (/^\p{L}+$/u.test(name)) return name.length < 3 ? words.includes(name) : wordForms(name);
    // Sizes in numbers: "120 × 160 см" is in "1бр 120/160" and "150*220"; "100 л" needs its unit ("100л").
    const own = numbersIn(name);
    if (own.length >= 2 && hasRun(numbers, own)) return true;
    if (own.length === 1) {
      const withUnit = bareText(name).match(/\d+\p{L}+/u)?.[0];
      if (withUnit && flat.includes(withUnit)) return true;
    }
    // Several words ("Светло син"): the whole name, letters and digits only, or a longer word only it has.
    const whole = bareText(name);
    if (whole.length >= 3 && flat.includes(whole)) return true;
    return longWords[index].some((w) => !shared.has(w) && wordForms(w));
  });
  return named.length === 1 ? named[0] : null;
}
