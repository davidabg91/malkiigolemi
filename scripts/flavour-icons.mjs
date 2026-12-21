/**
 * Makes the flavour pictures in public/vkusove from the "Iconito Food" set (MIT licence, github.com/iconi-to/free-food).
 * Usage: node scripts/flavour-icons.mjs
 */
import sharp from "sharp";

const FROM = {
  pile: "chicken-wing", teleshko: "beef", govezhdo: "stew", agneshko: "lamb", svinsko: "pork", shunka: "ham", bekon: "bacon", nadenitsa: "sausage",
  pueshko: "turkey", zaeshko: "chicken", meso: "meatball", syomga: "salmon", "riba-ton": "tuna", riba: "fish", skaridi: "shrimp", kalmari: "squid",
  yaitse: "egg", sirene: "cheese", mlyako: "milk", yogurt: "yogurt", maslo: "butter", oriz: "rice", zarno: "oats", tsarevitsa: "corn", hlyab: "bread",
  pasta: "pasta-dish", zelenchutsi: "salad", morkov: "carrot", kartof: "potato", brokoli: "broccoli", spanak: "spinach", tikvichka: "zucchini",
  domat: "tomato", chushka: "bell-pepper", chesan: "garlic", luk: "onion", gabi: "mushroom", maslini: "olive", bob: "bean", leshta: "lentil",
  bilki: "rosemary", menta: "mint", shokolad: "chocolate", vaniliya: "ice-cream", karamel: "maple-syrup", med: "honey", biskvita: "cookie",
  torta: "cake", bonbon: "candy", fastatsi: "peanut", oreh: "walnut", badem: "almond", kafe: "coffee", chai: "tea", yagoda: "strawberry",
  borovinka: "blueberry", grozde: "grape", yabalka: "apple", portokal: "orange", limon: "lemon", laim: "lime", banan: "banana", dinya: "watermelon",
};
/** Not in the set: the closest drawing in the meat's own colour. */
const REPAINTED = {
  divech: ["beef", { brightness: 0.62, saturation: 0.8, hue: 8 }],
  drob: ["chicken", { brightness: 0.5, saturation: 1.9, hue: -8 }],
  pateshko: ["turkey", { brightness: 0.78, saturation: 0.9, hue: -12 }],
};

const jobs = [...Object.entries(FROM).map(([id, icon]) => [id, icon]), ...Object.entries(REPAINTED).map(([id, [icon, paint]]) => [id, icon, paint])];
const set = await (await fetch(`https://api.iconify.design/iconito.json?icons=${[...new Set(jobs.map((j) => j[1]))].join(",")}`)).json();
for (const [id, icon, paint] of jobs) {
  const { body, width = set.width ?? 24, height = set.height ?? 24 } = set.icons[icon];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="128" height="128" viewBox="0 0 ${width} ${height}">${body}</svg>`;
  const img = sharp(Buffer.from(svg), { density: 144 }).resize(128, 128);
  await (paint ? img.modulate(paint) : img).webp({ quality: 90, effort: 6 }).toFile(`public/vkusove/${id}.webp`);
}
