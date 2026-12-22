import { nameSearchKey } from "./name-key";

/** Something a typed text can be matched with: its name and any other names it is also known by. */
export type Suggestion = { label: string; also?: string[] };

/** One way of writing a name, for telling whether two are the same: „LAVAZZA “ and „Lavazza“ are. */
export const nameKey = (s: string) => s.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("bg");

// „Лаваца“ and "Lavazza": the Italian z is ц in Bulgarian, which the names' key writes as c.
const soundKey = (s: string) => nameSearchKey(s).replace(/c/g, "z");

/** How well a name fits what is typed: 0 = it begins with it, 1 = one of its words does, 2 = it is inside, null = no. */
function fit(name: string, typed: string, sounds: string[][]) {
  const plain = nameKey(name);
  if (plain.startsWith(typed)) return 0;
  const words = soundKey(name).split(" ");
  // Every typed word begins a word of the name, in either alphabet and by any usual spelling.
  if (sounds.length && sounds.every((forms) => forms.some((f) => words.some((w) => w.startsWith(f))))) return words[0] && sounds[0].some((f) => words[0].startsWith(f)) ? 0 : 1;
  // From two letters on, the middle of a word counts too.
  if (typed.length >= 2 && (plain.includes(typed) || (sounds.length === 1 && sounds[0].some((f) => f.length >= 2 && words.some((w) => w.includes(f)))))) return 2;
  return null;
}

/** The items that fit what is typed so far, the best first; otherwise in the order they came. */
export function suggest<T extends Suggestion>(items: T[], typed: string): T[] {
  const t = nameKey(typed);
  if (!t) return items;
  const sounds = t
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((w) => soundKey(w).split(" ").filter(Boolean))
    .filter((forms) => forms.length > 0);
  return items
    .map((item) => {
      const own = fit(item.label, t, sounds);
      const other = (item.also ?? []).map((n) => fit(n, t, sounds)).filter((n) => n !== null);
      // Its own name before another name of something else.
      const rank = Math.min(own ?? 9, ...other.map((n) => n + 0.5));
      return { item, rank };
    })
    .filter((x) => x.rank < 9)
    .sort((a, b) => a.rank - b.rank)
    .map((x) => x.item);
}

/** The item that is exactly what was typed, by its own or another name. */
export const exactSuggestion = <T extends Suggestion>(items: T[], typed: string) => {
  const key = nameKey(typed);
  return key === "" ? undefined : (items.find((i) => nameKey(i.label) === key) ?? items.find((i) => i.also?.some((n) => nameKey(n) === key)));
};
