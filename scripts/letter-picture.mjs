// Draws the picture on top of the weekly letter, public/mail/letter-top.png (mail programs show no SVG): bags, presents and
// price tags on the letter's dark brown, in the same flat style as the scenes of the orders (scripts/order-scenes.mts).
// Run again after a change here: node scripts/letter-picture.mjs
import sharp from "sharp";

const W = 640;
const H = 196;
const FLOOR = 178;
const DARK = "#2e2320";

let seed = 11;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

const COLORS = ["#d8201a", "#ffc93c", "#c0884f", "#f8ece4", "#27a044", "#2b86dc"];
const confetti = Array.from({ length: 46 }, (_, i) => {
  const x = 14 + rnd() * (W - 28);
  const y = 8 + rnd() * 120;
  const c = COLORS[i % COLORS.length];
  const shape =
    i % 3 === 0 ? `<circle r="3.2" fill="${c}"/>` : i % 3 === 1 ? `<rect x="-2.500" y="-5" width="5" height="10" rx="1.500" fill="${c}"/>` : `<path d="M-7 2q3.500-7 7 0t7 0" fill="none" stroke="${c}" stroke-width="2.600" stroke-linecap="round"/>`;
  return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${Math.round(rnd() * 180)})" opacity=".9">${shape}</g>`;
}).join("");

const shadow = (cx, rx) => `<ellipse cx="${cx}" cy="${FLOOR + 1}" rx="${rx}" ry="5" fill="#120c0a" opacity=".55"/>`;

/** A paper bag with two handles; what sticks out of it is drawn before it. */
const bag = (x, w, h, face, side, mark) => {
  const y = FLOOR - h;
  const d = w * 0.16;
  return `<path d="M${x + w * 0.3} ${y + 2}c0-${w * 0.42} ${w * 0.4}-${w * 0.42} ${w * 0.4} 0" fill="none" stroke="#f8ece4" stroke-width="5" stroke-linecap="round"/>
<path d="M${x + w} ${y}l${d}-7v${h}l-${d} 7z" fill="${side}"/><path d="M${x} ${y}h${w}v${h}h-${w}z" fill="${face}"/><path d="M${x} ${y}h${w}v7h-${w}z" fill="#000" opacity=".1"/>
<circle cx="${x + w * 0.3}" cy="${y + 13}" r="3.500" fill="${side}"/><circle cx="${x + w * 0.7}" cy="${y + 13}" r="3.500" fill="${side}"/>${mark}`;
};

/** A present with a ribbon and a bow. */
const present = (x, w, h, box, lid, ribbon) => {
  const y = FLOOR - h;
  const m = x + w / 2;
  const r = w * 0.09;
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="${box}"/><rect x="${m - r}" y="${y}" width="${2 * r}" height="${h}" fill="${ribbon}"/>
<rect x="${x - 5}" y="${y - 14}" width="${w + 10}" height="18" rx="4" fill="${lid}"/><rect x="${m - r}" y="${y - 14}" width="${2 * r}" height="18" fill="${ribbon}"/>
<path d="M${m} ${y - 15}c-${w * 0.42}-${w * 0.02}-${w * 0.36}-${w * 0.38} 0-${w * 0.05}c${w * 0.36}-${w * 0.33} ${w * 0.42}${w * 0.03} 0 ${w * 0.05}z" fill="${ribbon}"/><circle cx="${m}" cy="${y - 17}" r="${r * 0.8}" fill="#fff" opacity=".35"/>`;
};

const PERCENT = (s, ink) =>
  `<g transform="scale(${s})" fill="none" stroke="${ink}" stroke-width="6" stroke-linecap="round"><circle cx="-11" cy="-11" r="7"/><circle cx="11" cy="11" r="7"/><path d="M13-17-13 17"/></g>`;

/** A price tag hanging on a string from the top edge. */
const tag = (x, length, turn, face, ink, s = 1) => `<g transform="translate(${x} 0) rotate(${turn})"><path d="M0-10V${length}" stroke="#e3b27c" stroke-width="2.200"/>
<g transform="translate(0 ${length}) scale(${s})"><path d="M0-9 25 13V66q0 7-7 7h-36q-7 0-7-7V13z" fill="${face}" stroke="${face}" stroke-width="5" stroke-linejoin="round"/><circle cx="0" cy="8" r="5.500" fill="${DARK}"/><g transform="translate(0 44)">${PERCENT(0.88, ink)}</g></g></g>`;

const heart = (x, y, s, fill) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 11C-14 1-11-10-5-10-2-10 0-7 0-5 0-7 2-10 5-10 11-10 14 1 0 11Z" fill="${fill}"/>`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs><radialGradient id="glow" cx="50%" cy="62%" r="60%"><stop offset="0" stop-color="#6b4a35"/><stop offset=".55" stop-color="#46322a"/><stop offset="1" stop-color="${DARK}"/></radialGradient>
<linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${DARK}" stop-opacity="0"/><stop offset="1" stop-color="${DARK}"/></linearGradient></defs>
<rect width="${W}" height="${H}" fill="url(#glow)"/>
${confetti}
${tag(92, 26, 5, "#d8201a", "#ffffff", 0.95)}${tag(160, 8, -4, "#ffc93c", DARK, 0.72)}${tag(548, 24, -5, "#d8201a", "#ffffff", 0.95)}${tag(478, 8, 4, "#f8ece4", "#c0884f", 0.72)}
${shadow(320, 196)}
${present(184, 74, 52, "#27a044", "#1f8a39", "#ffc93c")}
<path d="M348 74c10-34 34-40 46-26l-8 40z" fill="#2b86dc"/><rect x="306" y="52" width="34" height="52" rx="5" fill="#ffc93c"/><circle cx="286" cy="76" r="19" fill="#f8ece4"/>
${bag(262, 118, 98, "#d8201a", "#a91610", heart(321, 134, 2.3, "#ffffff"))}
${present(404, 60, 68, "#f8ece4", "#ecdacf", "#d8201a")}
<rect y="${H - 26}" width="${W}" height="26" fill="url(#fade)"/>
</svg>`;

await sharp(Buffer.from(svg), { density: 72 * (1160 / W) })
  .resize(1160)
  .png({ palette: true, colours: 200, dither: 0.6 })
  .toFile("public/mail/letter-top.png");
console.log("public/mail/letter-top.png");
