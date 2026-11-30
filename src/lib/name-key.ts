/**
 * A spelling-proof "skeleton" of people's names for search, whatever alphabet or spelling they were typed in:
 * „Дейвид“, „Deyvid“, „Deivid“ and „Dejvid“ all become "deivid"; „Мария“, „Mariya“, „Maria“ and „Mariq“ become "maria".
 *
 * Cyrillic is first written in Latin the official way, then the usual ways of writing the same Bulgarian sound
 * fold into one: й / y / i → i, ц / ts / tz → c, ч / ch / tch → ch, ж / zh, ш / sh, ю / yu / iu → iu,
 * я / ya / ia / q → ia, w → v, ph → f, th → t, kh → h, x → ks, and doubled letters collapse (ii → i, nn → n).
 *
 * Some letters can't be told apart from the Latin alone, so each word gets a second reading: a Latin j is й in
 * „Jordan“ but ж in „Jivko“, a Latin c is ц in „Cvetan“ but к in „Nicole“, and ъ is written a or u („Petar“,
 * „Petur“). The first reading takes й / ц / a, the second ж / к / u. A name is found when each word of the search
 * shows up, in either of its readings, inside some reading of the name.
 */

/** Cyrillic in the official Bulgarian Latin (ъ stays for now: it reads two ways). Also the Russian, Ukrainian and Serbian letters. */
const CYRILLIC: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m",
  н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sht",
  ъ: "ъ", ь: "y", ю: "yu", я: "ya", ѝ: "i",
  ё: "yo", ы: "i", э: "e", є: "ye", і: "i", ї: "yi", ґ: "g", ђ: "dzh", ј: "y", љ: "ly", њ: "ny", ћ: "ch", џ: "dzh",
};

/** Latin letters whose mark makes them a sound of their own (č is ч, ă is ъ). Other marks are simply dropped (é → e). */
const MARKED: Record<string, string> = { č: "ch", ć: "ch", š: "sh", ž: "zh", đ: "dzh", ă: "ъ", ŭ: "ъ" };

/** Tried longest first at each place in a word. A pair is [first reading, second reading]. */
const FOLD: [string, string | [string, string]][] = [
  ["tch", "ch"],
  ["ch", "ch"],
  ["sh", "sh"],
  ["zh", "zh"],
  ["ts", "c"],
  ["tz", "c"],
  ["ck", "k"],
  ["kh", "h"],
  ["ph", "f"],
  ["th", "t"],
  ["j", ["i", "zh"]],
  ["c", ["c", "k"]],
  ["ъ", ["a", "u"]],
  ["y", "i"],
  ["w", "v"],
  ["q", "ia"],
  ["x", "ks"],
];

/** The words of a text in plain lower-case Latin (with ъ still in), split at anything that isn't a letter or digit. */
function latinWords(text: string): string[] {
  let out = "";
  for (const ch of text.normalize("NFC").toLowerCase()) out += CYRILLIC[ch] ?? MARKED[ch] ?? ch;
  return out
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/['’`]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

function fold(word: string, second: boolean): string {
  let out = "";
  for (let i = 0; i < word.length; ) {
    const rule = FOLD.find(([from]) => word.startsWith(from, i));
    if (rule) {
      const to = rule[1];
      out += typeof to === "string" ? to : to[second ? 1 : 0];
      i += rule[0].length;
    } else {
      out += word[i];
      i++;
    }
  }
  return out.replace(/(.)\1+/gu, "$1");
}

/** The readings of one word, usually just one. */
function readings(word: string): string[] {
  const first = fold(word, false);
  const second = fold(word, true);
  return second === first ? [first] : [first, second];
}

/** What to store for searching by these names: every reading of every word, space-separated (e.g. "deivid dimitrov"). */
export function nameSearchKey(...parts: (string | null | undefined)[]): string {
  const words = new Set<string>();
  for (const part of parts) if (part) for (const w of latinWords(part)) for (const r of readings(w)) words.add(r);
  return [...words].join(" ");
}

/**
 * One typed search word as the readings each of its parts may take: „Мария-Магдалена“ gives [["maria"], ["magdalena"]],
 * „Jivko“ gives [["ivko", "zhivko"]]. Every part must be found, in any of its readings.
 */
export function nameQueryParts(word: string): string[][] {
  return latinWords(word).map(readings);
}
