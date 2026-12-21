/**
 * Flavours for the admin's picker, each with a drawn picture in /public/vkusove (the "Iconito Food" set, MIT licence;
 * see LICENSE.txt there and scripts/flavour-icons.mjs). Nothing is stored about the picture: it is found again from the words in the name, so
 * "Телешко със сьомга" shows both, and a flavour typed by hand gets its picture as well.
 */
type Flavour = {
  id: string;
  name: string;
  /** Beginnings of words that mean this flavour, in small letters. */
  words: string[];
  /** Also a scent of detergents, creams and the like, so on its own it does not make the choice a "вкус". */
  scent?: true;
};

export const FLAVOUR_GROUPS: { title: string; flavours: Flavour[] }[] = [
  {
    title: "Месо и риба",
    flavours: [
      { id: "pile", name: "Пиле", words: ["пиле", "пилешк", "пилет", "кокош"] },
      { id: "teleshko", name: "Телешко", words: ["телешк", "теле "] },
      { id: "govezhdo", name: "Говеждо", words: ["говежд"] },
      { id: "agneshko", name: "Агнешко", words: ["агнешк", "агне "] },
      { id: "svinsko", name: "Свинско", words: ["свинск"] },
      { id: "pueshko", name: "Пуешко", words: ["пуешк", "пуйк"] },
      { id: "pateshko", name: "Патешко", words: ["патешк", "патица"] },
      { id: "zaeshko", name: "Заешко", words: ["заешк", "заек "] },
      { id: "divech", name: "Дивеч", words: ["дивеч", "еленск", "глиган"] },
      { id: "drob", name: "Дроб", words: ["черен дроб", "дроб", "дробчет"] },
      { id: "meso", name: "Месо", words: ["месо", "месн", "кюфте"] },
      { id: "shunka", name: "Шунка", words: ["шунк"] },
      { id: "bekon", name: "Бекон", words: ["бекон"] },
      { id: "nadenitsa", name: "Наденица", words: ["наденич", "наденица", "колбас", "салам"] },
      { id: "syomga", name: "Сьомга", words: ["сьомг", "пъстърв"] },
      { id: "riba-ton", name: "Риба тон", words: ["риба тон", "тон "] },
      { id: "riba", name: "Риба", words: ["риба", "рибн", "рибе", "треск", "скумри", "сардин"] },
      { id: "skaridi", name: "Скариди", words: ["скарид"] },
      { id: "kalmari", name: "Калмари", words: ["калмар"] },
    ],
  },
  {
    title: "Млечни, зърнени и яйца",
    flavours: [
      { id: "yaitse", name: "Яйце", words: ["яйц", "яйч"] },
      { id: "sirene", name: "Сирене", words: ["сирен", "кашкавал", "чедър", "пармезан"] },
      { id: "mlyako", name: "Мляко", words: ["мляко", "млечн"] },
      { id: "yogurt", name: "Йогурт", words: ["йогурт", "кисело мляко", "сметан"] },
      { id: "maslo", name: "Масло", words: ["масло "] },
      { id: "oriz", name: "Ориз", words: ["ориз"] },
      { id: "zarno", name: "Зърнени", words: ["зърн", "пшени", "овес", "ечемик"] },
      { id: "tsarevitsa", name: "Царевица", words: ["царевиц", "царевич"] },
      { id: "hlyab", name: "Хляб", words: ["хляб"] },
      { id: "pasta", name: "Спагети", words: ["спагети", "макарон"] },
    ],
  },
  {
    title: "Зеленчуци и подправки",
    flavours: [
      { id: "zelenchutsi", name: "Зеленчуци", words: ["зеленчу", "салат"] },
      { id: "morkov", name: "Морков", words: ["морков"] },
      { id: "kartof", name: "Картоф", words: ["картоф"] },
      { id: "brokoli", name: "Броколи", words: ["брокол"] },
      { id: "spanak", name: "Спанак", words: ["спанак"] },
      { id: "tikvichka", name: "Тиквичка", words: ["тиквич"] },
      { id: "domat", name: "Домат", words: ["домат"] },
      { id: "chushka", name: "Чушка", words: ["чушк", "пипер"] },
      { id: "chesan", name: "Чесън", words: ["чеснов", "чесън"] },
      { id: "luk", name: "Лук", words: ["лук ", "лучен"] },
      { id: "gabi", name: "Гъби", words: ["гъби", "гъба", "гъбен", "манатарк"] },
      { id: "maslini", name: "Маслини", words: ["маслин"] },
      { id: "bob", name: "Боб", words: ["боб "] },
      { id: "leshta", name: "Леща", words: ["леща"] },
      { id: "bilki", name: "Билки", words: ["билк", "розмарин"], scent: true },
      { id: "menta", name: "Мента", words: ["мента", "ментов"], scent: true },
    ],
  },
  {
    title: "Сладко, ядки и напитки",
    flavours: [
      { id: "shokolad", name: "Шоколад", words: ["шокол", "какао"] },
      { id: "vaniliya", name: "Ванилия", words: ["ванил"], scent: true },
      { id: "karamel", name: "Карамел", words: ["карамел"] },
      { id: "med", name: "Мед", words: ["мед ", "меден"], scent: true },
      { id: "biskvita", name: "Бисквита", words: ["бисквит"] },
      { id: "torta", name: "Торта", words: ["торта"] },
      { id: "bonbon", name: "Бонбон", words: ["бонбон"] },
      { id: "fastatsi", name: "Фъстъци", words: ["фъстъ"] },
      { id: "oreh", name: "Орех", words: ["орех", "орехов", "лешни"] },
      { id: "badem", name: "Бадем", words: ["бадем"], scent: true },
      { id: "kafe", name: "Кафе", words: ["кафе ", "капучино", "еспресо"] },
      { id: "chai", name: "Чай", words: ["чай "] },
    ],
  },
  {
    title: "Плодове",
    flavours: [
      { id: "yagoda", name: "Ягода", words: ["ягод"], scent: true },
      { id: "borovinka", name: "Боровинка", words: ["боровинк"], scent: true },
      { id: "grozde", name: "Грозде", words: ["грозд"], scent: true },
      { id: "yabalka", name: "Ябълка", words: ["ябълк"], scent: true },
      { id: "portokal", name: "Портокал", words: ["портокал", "мандарин"], scent: true },
      { id: "limon", name: "Лимон", words: ["лимон"], scent: true },
      { id: "laim", name: "Лайм", words: ["лайм"], scent: true },
      { id: "banan", name: "Банан", words: ["банан"], scent: true },
      { id: "dinya", name: "Диня", words: ["диня", "динен"], scent: true },
    ],
  },
];

const ALL = FLAVOUR_GROUPS.flatMap((g) => g.flavours);

/** The name as words in small letters with a space before and after each, so a word is found by its beginning (or whole). */
export const spacedWords = (name: string) => ` ${name.toLocaleLowerCase("bg").replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

/** The flavours a name speaks of, in its own order: "Пилешко месо и ориз" is chicken and rice. */
export function flavoursIn(name: string): Flavour[] {
  const text = spacedWords(name);
  const found = ALL.flatMap((flavour) => {
    // The longest word that fits, so "риба тон" is tuna and "зелена ябълка" is the green one.
    const hits = flavour.words.map((w) => ({ from: text.indexOf(` ${w}`), size: w.length })).filter((h) => h.from >= 0);
    if (!hits.length) return [];
    const hit = hits.reduce((a, b) => (b.size > a.size ? b : a));
    return [{ flavour, from: hit.from, to: hit.from + hit.size }];
  });
  const clear = found.filter((a) => !found.some((b) => b !== a && b.from <= a.from && b.to >= a.to && b.to - b.from > a.to - a.from));
  // "Месо" says nothing next to the animal it is from.
  const telling = clear.length > 1 ? clear.filter((f) => f.flavour.id !== "meso") : clear;
  return telling.sort((a, b) => a.from - b.from).map((f) => f.flavour);
}

/** The pictures for a name, two at most; none for a name without a flavour in it. */
export const flavourPictures = (name: string) => flavoursIn(name).slice(0, 2).map((f) => `/vkusove/${f.id}.webp`);

/** Whether a product's whole list is flavours. A list of scents alone ("Лимон", "Мента") is not: it may be a detergent's. */
export function areFlavours(names: readonly string[]) {
  const each = names.map(flavoursIn);
  return each.length > 0 && each.every((f) => f.length > 0) && each.some((f) => f.some((x) => !x.scent));
}
