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
export function quantityOf(comment: string): { qty: number; sure: boolean } {
  // "1' бр" is "1 бр" with a slip of the finger.
  const text = comment.toLowerCase().replace(/\s+/g, " ").replace(/(\d)['’`"]+/g, "$1").trim();
  if (!text) return { qty: 0, sure: false };
  // "комплект от 4 бр" may mean one set or four pieces: let the shop check.
  const ambiguous = /комплект/.test(text) && /\d/.test(text) && !/\d+\s*комплект/.test(text);
  // More than one thing in one comment: "от двете по 1", "2 бр 100л и 2 бр 24л", "1 голяма и 2 малки".
  const several =
    new RegExp(`${START}по\\s*(?:\\d|(?:${WORDS})${END})`).test(text) ||
    new RegExp(`${START}(?:двете|двата|трите|всички|всичките|всеки|всяка|всяко)${END}`).test(text) ||
    (text.match(new RegExp(`(?:\\d{1,2}|${START}(?:${WORDS}))\\s*${UNIT}${END}`, "g"))?.length ?? 0) > 1 ||
    new RegExp(`(?:\\sи|,)\\s*(?:\\d{1,2}|(?:${WORDS}))${END}\\s*[а-яa-z]`).test(text);
  const sure = !several;

  // "2 бр", "5броя", "3 комплекта", "х2", "2x"
  const digitUnit = text.match(new RegExp(`(\\d{1,2})\\s*${UNIT}${END}`, "i")) ?? text.match(/(?:^|\s)[xх]\s*(\d{1,2})(?!\d)|(\d{1,2})\s*[xх](?![а-яa-z])/i);
  if (digitUnit) return { qty: Math.max(1, Number(digitUnit[1] ?? digitUnit[2])), sure: sure && !ambiguous };

  // "два броя", "един комплект"
  const wordUnit = text.match(new RegExp(`(?:^|\\s)(${WORDS})\\s+${UNIT}`, "i"));
  if (wordUnit) return { qty: WORD_NUMBERS[wordUnit[1]] ?? 1, sure };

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
    return { qty: 1, sure: justMe || new RegExp(`${START}(?:бр|брой)${END}`).test(text) };
  }
  return { qty: 0, sure: false };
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
  const found = new Set<number>();
  for (const m of text.matchAll(EURO)) {
    if (NOT_THE_PRICE.test(text.slice(Math.max(0, (m.index ?? 0) - 25), m.index))) continue;
    const cents = Math.round(Number((m[1] ?? m[2]).replace(",", ".")) * 100);
    if (cents > 0) found.add(cents);
  }
  return found.size === 1 ? [...found][0] : null;
}

const lower = (s: string) => s.toLocaleLowerCase("bg");
/** Letters and digits only, lower-cased: "120 / 160", "120 на 160", "120x160" and "120/160" are the same. */
const bareText = (s: string) =>
  lower(s)
    .replace(/(\d)\s*(?:на|x|х|\*|\/|-)\s*(?=\d)/g, "$1")
    .replace(/[^\p{L}\p{N}]+/gu, "");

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
  const named = options.filter((option) => {
    const name = lower(option).trim();
    if (!/^\p{L}+$/u.test(name)) {
      // Several words or digits ("Светло син", "120/160", "100 л"): the whole name, letters and digits only.
      const whole = bareText(name);
      return whole.length >= 3 && flat.includes(whole);
    }
    if (name.length < 3) return words.includes(name);
    return stemsOf(name).some((stem) => words.some((w) => w.startsWith(stem) && w.length <= stem.length + 3));
  });
  return named.length === 1 ? named[0] : null;
}
