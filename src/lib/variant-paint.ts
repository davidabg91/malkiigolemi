import { isSizeName, swatchOf } from "./product-colors";

/**
 * The dot of a choice that is not one of the ready-made colours: a flavour ("Пиле", "Сьомга и ориз"), a scent, a
 * model. A word the shop knows gets the colour people expect of it; any other name gets one of its own. Within one
 * product no two dots look the same.
 */

/** Beginnings of words, so "пилешко" and "пиле" are both found. Where two fit at the same place, the earlier one here wins. */
const WORDS: [string, string][] = [
  // Food for pets
  ["пил", "#edb84a"],
  ["говежд", "#a5382c"],
  ["телешк", "#c4574a"],
  ["агн", "#b9785a"],
  ["сьомг", "#f7796b"],
  ["пъстърв", "#d99a8f"],
  ["риб", "#2f7fd0"],
  ["скарид", "#f4a08a"],
  ["пуйк", "#5fa8a0"],
  ["пуешк", "#5fa8a0"],
  ["пати", "#7d5a94"],
  ["патешк", "#7d5a94"],
  ["заек", "#a99379"],
  ["заешк", "#a99379"],
  ["свин", "#ee9dab"],
  ["шунк", "#f0818f"],
  ["черен дроб", "#6b2a2a"],
  ["дроб", "#6b2a2a"],
  ["дивеч", "#74803a"],
  ["елен", "#74803a"],
  ["ориз", "#e8dfbf"],
  ["зеленчу", "#58a84c"],
  ["морков", "#ee7d1f"],
  ["сирен", "#f7d774"],
  // Sweets, drinks, scents
  ["ягод", "#e3324d"],
  ["малин", "#d12b6a"],
  ["боровинк", "#4a4fa3"],
  ["череш", "#a3162f"],
  ["вишн", "#a3162f"],
  ["ванил", "#f4e3a1"],
  ["шоколад", "#5a3321"],
  ["какао", "#5a3321"],
  ["карамел", "#c27a2c"],
  ["лешник", "#94653a"],
  ["кафе", "#4b2e1e"],
  ["банан", "#f7d93c"],
  ["лимон", "#f2e02f"],
  ["портокал", "#f58b1b"],
  ["прасков", "#fbb27a"],
  ["кайси", "#f7a54a"],
  ["ябълк", "#8cc63f"],
  ["грозд", "#6c3d85"],
  ["дин", "#f0505f"],
  ["кокос", "#efe9dc"],
  ["мента", "#6fcfa8"],
  ["лавандул", "#a48ad4"],
  ["роза", "#ee7fa4"],
  ["море", "#2d86c9"],
  ["океан", "#2d86c9"],
  // Colours in another form than the ready-made ones: "Червена", "Синьо"
  ["черв", "#d6332c"],
  ["розов", "#f28cb1"],
  ["оранж", "#f28a1e"],
  ["жълт", "#f5cf2e"],
  ["злат", "#c9a23f"],
  ["зелен", "#3d9a50"],
  ["син", "#2f6fde"],
  ["лилав", "#8a4fc7"],
  ["черен", "#1c1c1c"],
  ["черн", "#1c1c1c"],
  ["бял", "#ffffff"],
  ["бел", "#ffffff"],
  ["сив", "#9aa0a6"],
  ["сребр", "#c9ccd1"],
  ["беж", "#dccbb0"],
  ["кафяв", "#7a5236"],
];

/** For names that say nothing about a colour. */
const PALETTE = [
  "#e4572e", "#2f6fde", "#3d9a50", "#f5b700", "#8a4fc7", "#17a2a2", "#e0559a", "#7a5236", "#8cc63f", "#1d2f5e", "#f28a1e", "#6ec1e4",
  "#7b1e2b", "#b8a1e3", "#1f5c3f", "#f7a8b8", "#5c6b73", "#c9a23f", "#4a4fa3", "#9fd8b4", "#c2185b", "#d9c7a0", "#00796b", "#ffd97a",
];

const MANY = "conic-gradient(#e4572e, #f5cf2e, #3d9a50, #2f6fde, #8a4fc7, #e4572e)";
const MANY_WORDS = [" шарен", " многоцвет", " микс", " асорти"];

const spaced = (name: string) => ` ${name.toLocaleLowerCase("bg").replace(/[^\p{L}\p{N}]+/gu, " ").trim()}`;

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const distance = (a: string, b: string) => {
  const [x, y] = [channels(a), channels(b)];
  // Weighted the way the eye weighs red, green and blue ("redmean").
  const red = (x[0] + y[0]) / 2;
  return Math.sqrt((2 + red / 256) * (x[0] - y[0]) ** 2 + 4 * (x[1] - y[1]) ** 2 + (2 + (255 - red) / 256) * (x[2] - y[2]) ** 2);
};
/** Closer than this, two small dots look alike: a known word keeps its colour a little longer than a made-up one is given. */
const ALIKE = { word: 75, other: 110 };

/** The colour of the first ingredient named, unless another choice has it: then the next one ("Пиле", "Пиле и ориз"). */
function knownPaint(name: string, taken: string[]) {
  const text = spaced(name);
  return WORDS.map(([word, hex]) => ({ hex, at: text.indexOf(` ${word}`) }))
    .filter((w) => w.at >= 0)
    .sort((a, b) => a.at - b.at)
    // "Черен дроб" is liver, not black: one word for each place in the name.
    .filter((w, i, all) => w.at !== all[i - 1]?.at)
    .find((w) => taken.every((t) => distance(t, w.hex) >= ALIKE.word))?.hex;
}

/** A colour from the palette; the same name starts from the same place in it everywhere. */
function otherPaint(name: string, taken: string[]) {
  let hash = 0;
  for (const c of spaced(name)) hash = (hash * 31 + c.codePointAt(0)!) >>> 0;
  const own = PALETTE.map((_, i) => PALETTE[(hash + i) % PALETTE.length]);
  const gap = (hex: string) => Math.min(...taken.map((t) => distance(t, hex)));
  return own.find((hex) => gap(hex) >= ALIKE.other) ?? own.reduce((best, hex) => (gap(hex) > gap(best) ? hex : best));
}

/** The CSS background of each choice's dot, by name; sizes have none. */
export function variantPaints(names: readonly string[]): Map<string, string> {
  const paints = new Map<string, string>();
  const taken: string[] = [];
  const give = (name: string, hex: string | null | undefined) => {
    if (!hex) return;
    paints.set(name, hex);
    taken.push(hex);
  };
  const left = () => names.filter((n) => !paints.has(n) && !isSizeName(n));
  // The surest first, so that the made-up colours keep away from all of them: ready-made colours, known words, the rest.
  for (const name of names) give(name, swatchOf(name));
  const mixed = left().find((n) => MANY_WORDS.some((w) => spaced(n).startsWith(w)));
  if (mixed) paints.set(mixed, MANY);
  for (const name of left()) give(name, knownPaint(name, taken));
  for (const name of left()) give(name, otherPaint(name, taken));
  return paints;
}
