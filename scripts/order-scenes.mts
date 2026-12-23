// Draws the pictures of an order's way: public/order/<stage>.svg for the order's page (they move a little) and
// public/mail/scene-<stage>.png for the e-mails (mail programs show no SVG), and the round step icons and the couriers'
// logos for the e-mails. The colours come from src/lib/order-look.ts.
// Run again after a change here or there: npx tsx scripts/order-scenes.mts
import { mkdir, readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { type OrderStage, STAGE_LOOK } from "../src/lib/order-look";

const W = 640;
const H = 220;
const GROUND = 178;

const mix = (a: string, b: string, t: number) =>
  "#" +
  [1, 3, 5]
    .map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t))
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("");

const cloud = (x: number, y: number, s: number, cls = "drift") =>
  `<g transform="translate(${x} ${y}) scale(${s})"><g class="${cls}" fill="#fff" opacity=".85"><ellipse cx="0" cy="0" rx="34" ry="13"/><circle cx="-10" cy="-9" r="13"/><circle cx="9" cy="-12" r="17"/></g></g>`;

const tree = (x: number, s: number, leaf: string, leaf2: string) =>
  `<g transform="translate(${x} ${GROUND}) scale(${s})"><rect x="-3" y="-26" width="6" height="28" rx="3" fill="#8a5a3c"/><circle cx="0" cy="-44" r="23" fill="${leaf}"/><circle cx="7" cy="-50" r="13" fill="${leaf2}"/></g>`;

const pine = (x: number, s: number, leaf: string, leaf2: string) =>
  `<g transform="translate(${x} ${GROUND}) scale(${s})"><rect x="-3" y="-14" width="6" height="16" rx="2" fill="#8a5a3c"/><path d="M0-74 22-36H-22ZM0-54 27-12H-27Z" fill="${leaf}" stroke="${leaf}" stroke-width="5" stroke-linejoin="round"/><path d="M0-74 22-36H2ZM2-46 27-12H4Z" fill="${leaf2}" opacity=".5"/></g>`;

const shadow = (cx: number, cy: number, rx: number) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${Math.max(4, rx * 0.075)}" fill="#1d1230" opacity=".16"/>`;

/** A closed parcel standing on y, x is its left side. */
const parcel = (x: number, y: number, w: number, h: number, { tape = "#e8b06a", heart = false } = {}) => {
  const d = w * 0.17;
  return `<g><path d="M${x} ${y - h}l${d}-${d * 0.75}h${w}l-${d} ${d * 0.75}z" fill="#eebd80"/><path d="M${x + w} ${y - h}l${d}-${d * 0.75}v${h}l-${d} ${d * 0.75}z" fill="#b97a3d"/><rect x="${x}" y="${y - h}" width="${w}" height="${h}" fill="#d99a57"/><rect x="${x + w * 0.4}" y="${y - h}" width="${w * 0.2}" height="${h * 0.42}" fill="${tape}"/><path d="M${x + w * 0.4} ${y - h}l${d}-${d * 0.75}h${w * 0.2}l-${d} ${d * 0.75}z" fill="${mix(tape, "#ffffff", 0.35)}"/>${
    heart
      ? `<g transform="translate(${x + w * 0.5} ${y - h * 0.26}) scale(${w / 90})"><path d="M0 11C-14 1-11-10-5-10-2-10 0-7 0-5 0-7 2-10 5-10 11-10 14 1 0 11Z" fill="#d8201a"/></g>`
      : `<rect x="${x + w * 0.1}" y="${y - h * 0.36}" width="${w * 0.36}" height="${h * 0.24}" rx="3" fill="#fff"/><path d="M${x + w * 0.15} ${y - h * 0.28}h${w * 0.26}M${x + w * 0.15} ${y - h * 0.2}h${w * 0.17}" stroke="#a9927e" stroke-width="2.500" stroke-linecap="round"/>`
  }</g>`;
};

/** Paper confetti around the middle; the same every time it is drawn. */
const confetti = (colors: string[]) => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  return Array.from({ length: 34 }, (_, i) => {
    const x = 60 + rnd() * 520;
    const y = 8 + rnd() * 108;
    const c = colors[i % colors.length];
    const turn = Math.round(rnd() * 180);
    const shape =
      i % 3 === 0 ? `<circle r="4" fill="${c}"/>` : i % 3 === 1 ? `<rect x="-3" y="-6" width="6" height="12" rx="2" fill="${c}"/>` : `<path d="M-8 2q4-8 8 0t8 0" fill="none" stroke="${c}" stroke-width="3" stroke-linecap="round"/>`;
    return `<g transform="translate(${x.toFixed(0)} ${y.toFixed(0)}) rotate(${turn})"><g class="flutter" style="animation-delay:-${(rnd() * 4).toFixed(1)}s">${shape}</g></g>`;
  }).join("");
};

const PARTY = ["#d8201a", "#2b86dc", "#27a044", "#6d4fe0", "#ff8a3c", "#ffffff"];

const badge = (x: number, y: number, r: number, color: string, mark: string) =>
  `<g transform="translate(${x} ${y})"><g class="pop"><circle r="${r}" fill="#fff"/><circle r="${r - 5}" fill="${color}"/><g fill="none" stroke="#fff" stroke-width="${r * 0.2}" stroke-linecap="round" stroke-linejoin="round" transform="scale(${r / 30})">${mark}</g></g></g>`;
const CHECK = `<path d="M-11 1-3 9 12-8" stroke-width="6"/>`;
const CROSS = `<path d="M-8-8 8 8M8-8-8 8" stroke-width="6"/>`;

/** The shopping bag of the shop, full of things. */
const bag = () => `${shadow(320, GROUND + 4, 74)}
<g class="bob">
<g><path d="M286 96V60q0-7 7-7h17q7 0 7 7v36z" fill="#7a4326"/><rect x="286" y="66" width="31" height="18" fill="#f4d9b4"/><circle cx="301" cy="75" r="6" fill="#7a4326"/></g>
<g><path d="M330 98V66q0-9 5-13V38h12v15q5 4 5 13v32z" fill="#2f9a57"/><rect x="334" y="33" width="14" height="9" rx="3" fill="#f3c13d"/><rect x="330" y="68" width="22" height="16" fill="#fff" opacity=".9"/></g>
<path d="M355 100 372 48q3-7 9-4 6 4 3 10L372 100z" fill="#e9b46b"/><path d="m367 62 9 4m-13 9 9 4" stroke="#b97a3d" stroke-width="3" stroke-linecap="round"/>
<path d="M262 88H378L388 ${GROUND - 6}q1 9-8 9H260q-9 0-8-9Z" fill="#2b6fd6"/><path d="M340 88h38l10 ${GROUND - 94}q1 9-8 9h-34z" fill="#1f57b0" opacity=".55"/>
<path d="M292 106v-10a28 28 0 0 1 56 0v10" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/><circle cx="292" cy="108" r="5" fill="#ffc93c"/><circle cx="348" cy="108" r="5" fill="#ffc93c"/>
<g transform="translate(320 146) scale(1.6)"><path d="M0 11C-14 1-11-10-5-10-2-10 0-7 0-5 0-7 2-10 5-10 11-10 14 1 0 11Z" fill="#fff"/></g>
</g>`;

/** An open box that things go into. */
const packing = () => `${shadow(322, GROUND + 4, 104)}
<g class="drop" style="animation-delay:-.4s"><g transform="translate(276 78) rotate(-10)"><path d="M-17 34V-20q0-7 7-7h20q7 0 7 7v54z" fill="#7a4326"/><rect x="-17" y="-8" width="34" height="21" fill="#f4d9b4"/><circle cx="0" cy="2" r="7" fill="#7a4326"/></g></g>
<g class="drop" style="animation-delay:-1.3s"><g transform="translate(326 62)"><path d="M-12 46V0q0-10 6-14v-17H6v17q6 4 6 14v46z" fill="#2f9a57"/><rect x="-8" y="-37" width="16" height="10" rx="3" fill="#f3c13d"/><rect x="-12" y="4" width="24" height="18" fill="#fff" opacity=".92"/></g></g>
<g class="drop" style="animation-delay:-2.100s"><g transform="translate(374 84) rotate(9)"><rect x="-18" y="-20" width="36" height="46" rx="7" fill="#d8201a"/><rect x="-15" y="-31" width="30" height="13" rx="4" fill="#fff"/><rect x="-18" y="-6" width="36" height="18" fill="#ffe9b0"/><circle cx="0" cy="3" r="6" fill="#d8201a"/></g></g>
<path d="M252 108 218 84l18-14 40 24zM392 108l34-24-18-14-40 24z" fill="#eebd80"/>
<path d="M252 108h140v${GROUND - 105}q0 4-4 4H256q-4 0-4-4z" fill="#d99a57"/><path d="M252 108h140v10H252z" fill="#b97a3d" opacity=".55"/>
<path d="M252 108 226 128l22 8 34-28zM392 108l26 20-22 8-34-28z" fill="#e8ad69"/>
<rect x="270" y="142" width="50" height="26" rx="4" fill="#fff"/><path d="M278 151h32M278 159h20" stroke="#a9927e" stroke-width="3" stroke-linecap="round"/>
<g transform="translate(362 152) scale(1.250)"><path d="M0 11C-14 1-11-10-5-10-2-10 0-7 0-5 0-7 2-10 5-10 11-10 14 1 0 11Z" fill="#d8201a"/></g>`;

const wheel = (x: number) =>
  `<g transform="translate(${x} ${GROUND + 1})"><circle r="19" fill="#2b2333"/><circle r="9.500" fill="#e9e4f2"/><g class="spin"><path d="M-7 0H7M0-7V7" stroke="#8d84a3" stroke-width="3" stroke-linecap="round"/></g></g>`;

const van = () => `${shadow(330, GROUND + 20, 128)}
<g class="speed" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".9"><path d="M170 96h-46M184 122h-74M172 148h-38"/></g>
<g class="bob">
<path d="M214 66q0-12 12-12h126q8 0 8 8v112H222q-8 0-8-8z" fill="#fff"/>
<path d="M360 80h44q9 0 14 8l22 34q6 9 6 20v24q0 8-8 8h-78z" fill="#d8201a"/>
<path d="M374 92h28q5 0 8 5l16 25q2 4-3 4h-49q-4 0-4-4v-26q0-4 4-4z" fill="#d8f0ff"/><path d="m384 92-10 34h12l10-34z" fill="#fff" opacity=".7"/>
<path d="M214 146h232v20q0 8-8 8H222q-8 0-8-8z" fill="#b5130e"/><path d="M214 146h146v28H222q-8 0-8-8z" fill="#ffc93c"/>
<rect x="436" y="134" width="12" height="13" rx="5" fill="#ffe9a8"/><rect x="368" y="136" width="16" height="5" rx="2.500" fill="#8f0f0b"/>
<g transform="translate(286 101)"><circle r="31" fill="#ffeeb8"/><g transform="translate(0 2) scale(1.900)"><path d="M0 11C-14 1-11-10-5-10-2-10 0-7 0-5 0-7 2-10 5-10 11-10 14 1 0 11Z" fill="#d8201a"/></g></g>
</g>
${wheel(262)}${wheel(402)}`;

const road = () =>
  `<rect x="-20" y="${GROUND + 6}" width="${W + 40}" height="${H - GROUND}" fill="#4b4360"/><g class="road"><path d="M-80 ${GROUND + 25}H${W + 80}" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-dasharray="34 26" opacity=".85"/></g>`;

const shop = () => {
  const stripes = Array.from({ length: 8 }, (_, i) => {
    const x = 200 + i * 30;
    return `<path d="M${x} 66h30v26a15 15 0 0 1-30 0z" fill="${i % 2 ? "#ffffff" : "#d8201a"}"/>`;
  }).join("");
  return `${shadow(320, GROUND + 4, 150)}
<rect x="212" y="58" width="216" height="${GROUND - 56}" fill="#fff6ea"/><rect x="212" y="${GROUND - 12}" width="216" height="14" fill="#e6d3bd"/>
<path d="M208 40h224l8 26H200z" fill="#8f0f0b"/><rect x="262" y="26" width="116" height="28" rx="9" fill="#2e2320"/><path d="M282 40h76" stroke="#ffc93c" stroke-width="6" stroke-linecap="round" stroke-dasharray="14 10"/>
<rect x="228" y="100" width="104" height="58" rx="5" fill="#bfe6f5"/><path d="m248 100-20 34v24h8l34-58z" fill="#fff" opacity=".6"/><rect x="222" y="156" width="116" height="8" rx="3" fill="#b97a3d"/>
<rect x="354" y="100" width="54" height="${GROUND - 98}" rx="5" fill="#0f9b7a"/><rect x="362" y="108" width="38" height="36" rx="4" fill="#d2f3ea"/><circle cx="398" cy="152" r="3.500" fill="#ffc93c"/>
${stripes}
${parcel(254, 156, 42, 32, { heart: true })}
<g class="bob">${parcel(448, GROUND + 2, 62, 50, { heart: true })}</g>`;
};

const home = () => `${shadow(330, GROUND + 4, 160)}
<path d="M224 84h204v${GROUND - 82}H224z" fill="#fff6ea"/><path d="M206 92 316 22q10-6 20 0l110 70q-4 9-14 7L326 40 220 99q-10 2-14-7z" fill="#c0453a"/><path d="M326 34 432 99H220z" fill="#fff6ea"/><rect x="384" y="30" width="20" height="34" fill="#a93a30"/>
<circle cx="326" cy="70" r="13" fill="#bfe6f5" stroke="#e6d3bd" stroke-width="5"/>
<rect x="246" y="104" width="46" height="42" rx="5" fill="#bfe6f5" stroke="#e6d3bd" stroke-width="5"/><path d="M269 104v42M246 125h46" stroke="#e6d3bd" stroke-width="4"/>
<path d="M326 ${GROUND + 2}v-60q0-22 22-22t22 22v60z" fill="#27a044"/><circle cx="361" cy="146" r="3.500" fill="#ffc93c"/><rect x="314" y="${GROUND}" width="70" height="7" rx="3" fill="#d9c2a8"/>
<g class="bob">${parcel(388, GROUND + 4, 66, 54, { heart: true })}</g>
<g transform="translate(424 74)"><g class="pop"><path d="M0 22C-28 2-22-20-10-20-4-20 0-14 0-10 0-14 4-20 10-20 22-20 28 2 0 22Z" fill="#d8201a"/></g></g>`;

const card = () => `${shadow(320, GROUND + 4, 120)}
<g class="bob"><g transform="rotate(-7 320 110)">
<rect x="222" y="56" width="196" height="120" rx="16" fill="#6d4fe0"/><path d="M222 72a16 16 0 0 1 16-16h110L262 176h-24a16 16 0 0 1-16-16z" fill="#8b70f0"/>
<rect x="222" y="78" width="196" height="22" fill="#2a1a66"/><rect x="240" y="114" width="34" height="26" rx="5" fill="#ffc93c"/><path d="M240 127h34M257 114v26" stroke="#c98b00" stroke-width="2.500"/>
<path d="M240 156h58M310 156h26" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".85"/><circle cx="378" cy="150" r="14" fill="#d8201a"/><circle cx="394" cy="150" r="14" fill="#ffc93c" opacity=".9"/>
</g></g>
<g transform="translate(430 72)"><g class="pop"><circle r="32" fill="#fff"/><circle r="26" fill="#e2551f"/><path d="M0-13V1l9 7" fill="none" stroke="#fff" stroke-width="5.500" stroke-linecap="round" stroke-linejoin="round"/></g></g>`;

const cancelled = () => `${shadow(320, GROUND + 4, 90)}${parcel(262, GROUND + 2, 104, 84)}${badge(386, 92, 30, "#8a7b73", CROSS)}`;

const DRAW: Record<OrderStage, (l: { hill: string; hill2: string; leaf: string; leaf2: string }) => string> = {
  placed: (c) => `${confetti(PARTY)}${tree(118, 0.9, c.leaf, c.leaf2)}${tree(530, 1.1, c.leaf, c.leaf2)}${bag()}${badge(398, 96, 30, "#27a044", CHECK)}`,
  confirmed: (c) => `${cloud(110, 56, 0.9)}${cloud(540, 42, 1.1, "drift slow")}${tree(110, 1.1, c.leaf, c.leaf2)}${tree(520, 0.85, c.leaf, c.leaf2)}${packing()}`,
  shipped: (c) => `${cloud(96, 48, 1)}${cloud(548, 36, 1.2, "drift slow")}${pine(66, 0.95, c.leaf, c.leaf2)}${pine(108, 0.7, c.leaf, c.leaf2)}${pine(530, 0.8, c.leaf, c.leaf2)}${pine(574, 1.05, c.leaf, c.leaf2)}${road()}${van()}`,
  ready: (c) => `${cloud(104, 46, 1)}${cloud(548, 40, 1, "drift slow")}${tree(140, 1.15, c.leaf, c.leaf2)}${tree(566, 0.95, c.leaf, c.leaf2)}${shop()}`,
  delivered: (c) => `${confetti(PARTY)}${tree(150, 1.2, c.leaf, c.leaf2)}${tree(530, 1, c.leaf, c.leaf2)}${home()}`,
  unpaid: (c) => `${cloud(104, 50, 0.95)}${cloud(552, 120, 0.8, "drift slow")}${tree(120, 0.95, c.leaf, c.leaf2)}${card()}`,
  cancelled: () => `${cloud(120, 56, 0.9)}${cloud(530, 48, 1, "drift slow")}${cancelled()}`,
};

const STYLE = `<style>
.bob{animation:bob 2.4s ease-in-out infinite}.drift{animation:drift 9s ease-in-out infinite alternate}.slow{animation-duration:14s}
.spin{animation:spin 1s linear infinite}.road{animation:road 1s linear infinite}.speed{animation:speed 1.1s ease-in-out infinite}
.pop{animation:pop 2.6s ease-in-out infinite}.flutter{animation:flutter 4s ease-in-out infinite}.drop{animation:drop 2.8s ease-in-out infinite}
@keyframes bob{50%{transform:translateY(-3px)}}@keyframes drift{to{transform:translateX(22px)}}@keyframes spin{to{transform:rotate(360deg)}}
@keyframes road{to{transform:translateX(-60px)}}@keyframes speed{50%{transform:translateX(-14px);opacity:.4}}@keyframes pop{50%{transform:scale(1.08)}}
@keyframes flutter{50%{transform:translateY(9px) rotate(40deg)}}@keyframes drop{50%{transform:translateY(7px)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
</style>`;

function scene(stage: OrderStage, moving: boolean) {
  const { from, to, accent } = STAGE_LOOK[stage];
  const grey = stage === "cancelled";
  const c = {
    hill: mix(to, "#ffffff", 0.32),
    hill2: mix(to, accent, 0.28),
    leaf: grey ? "#b8aba4" : mix(accent, "#2f9a57", stage === "placed" || stage === "unpaid" ? 0.75 : 0.35),
    leaf2: grey ? "#cfc4be" : mix(mix(accent, "#2f9a57", stage === "placed" || stage === "unpaid" ? 0.75 : 0.35), "#ffffff", 0.28),
  };
  const land = `<path d="M-10 ${GROUND - 34}q90-52 190-22t180-10 160-16 140 26v90H-10z" fill="${c.hill}"/><path d="M-10 ${GROUND}q160-16 330-6t330-4v${H}H-10z" fill="${c.hill2}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${moving ? STYLE : `<rect width="${W}" height="${H}" fill="${from}"/>`}${land}${DRAW[stage](c)}</svg>\n`;
}

await mkdir("public/order", { recursive: true });
await mkdir("public/mail", { recursive: true });
for (const stage of Object.keys(STAGE_LOOK) as OrderStage[]) {
  await writeFile(`public/order/${stage}.svg`, scene(stage, true));
  // Twice the size it is shown at, for sharp screens.
  await sharp(Buffer.from(scene(stage, false)), { density: 72 * (1160 / W) }).resize(1160).png({ palette: true, colours: 128 }).toFile(`public/mail/scene-${stage}.png`);
}

// The steps under it: each in its stage's colour, and grey while it is still to come.
const STEP_ICONS: Record<string, [icon: string, stage: OrderStage]> = {
  placed: ["clipboard-check", "placed"],
  confirmed: ["package", "confirmed"],
  shipped: ["truck", "shipped"],
  ready: ["store", "ready"],
  delivered: ["house", "delivered"],
  taken: ["shopping-bag", "delivered"],
};
for (const [name, [icon, stage]] of Object.entries(STEP_ICONS)) {
  const { __iconData } = await import(`../node_modules/lucide-react/dist/esm/icons/${icon}.mjs`);
  const shapes = (__iconData.node as [string, Record<string, string>][])
    .map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).filter(([k]) => k !== "key").map(([k, v]) => `${k}="${v}"`).join(" ")}/>`)
    .join("");
  for (const [suffix, ground, line] of [["", STAGE_LOOK[stage].accent, "#ffffff"], ["-off", "#eee5df", "#a89a92"]]) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="88" height="88" viewBox="0 0 44 44"><circle cx="22" cy="22" r="22" fill="${ground}"/><g transform="translate(11 11) scale(.917)" fill="none" stroke="${line}" stroke-width="2.100" stroke-linecap="round" stroke-linejoin="round">${shapes}</g></svg>`;
    await sharp(Buffer.from(svg)).png({ palette: true }).toFile(`public/mail/step-${name}${suffix}.png`);
  }
}

// The couriers' logos, 56 px high at twice their size, on white.
for (const [courier, file] of Object.entries({ econt: "econt-logo.svg", speedy: "speedy-logo.svg", boxnow: "boxnow-logo.svg", pigeon: "pigeonexpress-logo.svg" })) {
  await sharp(await readFile(`public/${file}`), { density: 200 }).resize({ width: 240, height: 80, fit: "inside" }).flatten({ background: "#ffffff" }).png({ palette: true }).toFile(`public/mail/courier-${courier}.png`);
}
