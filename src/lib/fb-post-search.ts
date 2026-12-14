import { nameQueryParts, nameSearchKey } from "./name-key";

/**
 * Search in the collected posts (Админ → От Facebook → Постове). Every typed word must be found somewhere in the
 * post, in any order; part of a word is enough. Words are compared by their spelling-proof key (lib/name-key.ts), so
 * „kukla“ finds „Кукла“. A word with a digit in it is compared as typed: the key would make 100 the same as 10.
 */
const plain = (text: string) => text.normalize("NFKC").toLowerCase();
const wordsOf = (q: string) => plain(q).split(/\s+/).filter(Boolean);

export function postMatcher(q: string): (...texts: (string | null)[]) => boolean {
  const words = wordsOf(q).map((word) => ({ word, parts: /\d/.test(word) ? [] : nameQueryParts(word) }));
  return (...texts) => {
    const raw = plain(texts.filter(Boolean).join(" "));
    const key = nameSearchKey(raw);
    return words.every(({ word, parts }) => raw.includes(word) || (parts.length > 0 && parts.every((readings) => readings.some((r) => key.includes(r)))));
  };
}

/** The piece of the post's text around the first place a typed word is found, or its beginning. */
export function postSnippet(text: string, q: string, size = 160): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const matches = wordsOf(q).map((w) => postMatcher(w));
  let at = 0;
  for (const m of flat.matchAll(/\S+/g)) {
    if (matches.some((match) => match(m[0]))) {
      at = m.index;
      break;
    }
  }
  const from = at <= size / 2 ? 0 : flat.lastIndexOf(" ", at - size / 4) + 1;
  const piece = flat.slice(from, from + size);
  return `${from > 0 ? "… " : ""}${piece.trim()}${from + size < flat.length ? " …" : ""}`;
}
