// Draws the fir garland of the Christmas decoration into /public: fir twigs needle by needle, frosted pine
// sprigs, pine cones and bunches of red berries, laid along a hanging line and saved as pictures with a
// see-through background. Run by hand after changing it:  node scripts/xmas-fir.mjs
// The files it writes are committed; nothing runs this at build time.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const n = (v) => String(Math.round(v * 100) / 100);
const TAU = Math.PI * 2;

/** The same "random" numbers every run, so the garland does not change unless the script does. */
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Everything is collected by layer and by colour: one path per colour holds thousands of needles, which
 * keeps the drawing small enough to render quickly.
 */
function canvas() {
  const layers = new Map();
  const bucket = (layer, key) => {
    if (!layers.has(layer)) layers.set(layer, new Map());
    const colours = layers.get(layer);
    if (!colours.has(key)) colours.set(key, []);
    return colours.get(key);
  };
  return {
    line(layer, colour, width, x1, y1, x2, y2) {
      bucket(layer, `${colour}|${width}`).push(`M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}`);
    },
    raw(layer, markup) {
      bucket(layer, "raw").push(markup);
    },
    layer(name) {
      const colours = layers.get(name);
      if (!colours) return "";
      let svg = "";
      for (const [key, parts] of colours) {
        if (key === "raw") svg += parts.join("");
        else {
          const [colour, width] = key.split("|");
          svg += `<path d="${parts.join("")}" stroke="${colour}" stroke-width="${width}"/>`;
        }
      }
      return svg;
    },
  };
}

const FIR_DARK = ["#143824", "#18432b", "#1c4d31", "#123321"];
const FIR = ["#236238", "#2a7041", "#2f7b47", "#27693d", "#358650"];
const FIR_LIGHT = ["#3f9259", "#4aa065", "#57ad70", "#3a8a54"];

/** A fir twig: a thin stem with short flat needles leaning forward on both sides, shorter towards the tip. */
function twig(c, rand, layer, palette, x, y, angle, length, needle) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  c.line(layer, "#3a2a1a", 0.9, x, y, x + dx * length, y + dy * length);
  for (let s = 1.5; s < length; s += 1.25) {
    const px = x + dx * s;
    const py = y + dy * s;
    const reach = needle * (1 - 0.55 * (s / length)) * (0.8 + rand() * 0.4);
    for (const side of [-1, 1]) {
      const a = angle + side * (0.62 + rand() * 0.36);
      c.line(layer, palette[Math.floor(rand() * palette.length)], 0.95, px, py, px + Math.cos(a) * reach, py + Math.sin(a) * reach);
    }
  }
  // The tip's own little brush of needles.
  for (let k = -2; k <= 2; k++) {
    const a = angle + k * 0.3;
    c.line(layer, palette[Math.floor(rand() * palette.length)], 0.95, x + dx * length, y + dy * length, x + dx * length + Math.cos(a) * needle * 0.5, y + dy * length + Math.sin(a) * needle * 0.5);
  }
}

/** A sprig of long pine needles, white with frost towards the ends: the "snowy pine" of the garland. */
function frosted(c, rand, layer, x, y, angle, length) {
  const count = 12 + Math.floor(rand() * 5);
  for (let k = 0; k < count; k++) {
    const a = angle + (k / (count - 1) - 0.5) * 2.2 + (rand() - 0.5) * 0.14;
    const reach = length * (0.72 + rand() * 0.38);
    const ex = x + Math.cos(a) * reach;
    const ey = y + Math.sin(a) * reach;
    c.line(layer, "#5f8f6e", 0.85, x, y, ex, ey);
    // Frost on the outer part, thickest at the very end.
    const from = 0.38 + rand() * 0.2;
    c.line(layer, "#e9f3f6", 0.95, x + Math.cos(a) * reach * from, y + Math.sin(a) * reach * from, ex, ey);
    c.line(layer, "#ffffff", 1.05, x + Math.cos(a) * reach * 0.82, y + Math.sin(a) * reach * 0.82, ex, ey);
  }
}

/** A pine cone hanging by its stem end: rows of scales, each a little shield lit along its lower edge. */
function cone(c, rand, layer, x, y, turn, size) {
  const rows = [0.6, 0.86, 1, 0.97, 0.86, 0.7, 0.5, 0.3];
  const wide = size * 0.36;
  const step = size / (rows.length + 0.6);
  let body = `<ellipse cx="0" cy="${n(size * 0.48)}" rx="${n(wide * 0.9)}" ry="${n(size * 0.5)}" fill="#2e1c10"/>`;
  for (let r = rows.length - 1; r >= 0; r--) {
    const half = wide * rows[r];
    const count = Math.max(2, Math.round(rows[r] * 4));
    const cy = step * (r + 0.75);
    for (let k = 0; k < count; k++) {
      // Every other row is shifted by half a scale, as on a real cone.
      const t = count === 1 ? 0.5 : (k + (r % 2 ? 0.5 : 0)) / (count - (r % 2 ? 0 : 1));
      if (t > 1.001) continue;
      const cx = -half + t * half * 2;
      const rx = (half / count) * 1.25 + 0.6;
      const ry = step * 0.78;
      const shade = ["#7a4f2b", "#86572f", "#6f4726", "#8e5f35"][Math.floor(rand() * 4)];
      body += `<path d="M${n(cx - rx)} ${n(cy - ry * 0.5)}Q${n(cx)} ${n(cy - ry * 1.15)} ${n(cx + rx)} ${n(cy - ry * 0.5)}Q${n(cx + rx * 0.9)} ${n(cy + ry * 0.75)} ${n(cx)} ${n(cy + ry)}Q${n(cx - rx * 0.9)} ${n(cy + ry * 0.75)} ${n(cx - rx)} ${n(cy - ry * 0.5)}Z" fill="${shade}" stroke="#2a180c" stroke-width=".55"/>`;
      body += `<path d="M${n(cx - rx * 0.72)} ${n(cy + ry * 0.42)}Q${n(cx)} ${n(cy + ry * 1.05)} ${n(cx + rx * 0.72)} ${n(cy + ry * 0.42)}" fill="none" stroke="#c9995f" stroke-width=".9" stroke-linecap="round" opacity=".85"/>`;
      if (rand() < 0.45) body += `<path d="M${n(cx - rx * 0.5)} ${n(cy + ry * 0.62)}Q${n(cx)} ${n(cy + ry * 1.02)} ${n(cx + rx * 0.5)} ${n(cy + ry * 0.62)}" fill="none" stroke="#fff" stroke-width=".8" stroke-linecap="round" opacity=".75"/>`;
    }
  }
  c.raw(layer, `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(turn)})">${body}</g>`);
}

/** A bunch of glossy red berries on thin stalks. */
function berries(c, rand, layer, x, y, count) {
  let bunch = "";
  const placed = [];
  for (let k = 0; k < count; k++) {
    const a = rand() * TAU;
    const d = k === 0 ? 0 : 3.4 + rand() * 4.6;
    placed.push([x + Math.cos(a) * d, y + Math.sin(a) * d * 0.85, 2.9 + rand() * 1.3]);
  }
  for (const [bx, by] of placed) bunch += `<path d="M${n(x)} ${n(y - 5)}L${n(bx)} ${n(by)}" stroke="#4a2f1a" stroke-width=".7" fill="none"/>`;
  // Those lower down are in front.
  placed.sort((a, b) => a[1] - b[1]);
  for (const [bx, by, r] of placed) {
    bunch += `<circle cx="${n(bx)}" cy="${n(by)}" r="${n(r)}" fill="url(#berry)"/>`;
    bunch += `<ellipse cx="${n(bx - r * 0.34)}" cy="${n(by - r * 0.38)}" rx="${n(r * 0.3)}" ry="${n(r * 0.2)}" fill="#fff" opacity=".85" transform="rotate(-35 ${n(bx - r * 0.34)} ${n(by - r * 0.38)})"/>`;
    bunch += `<circle cx="${n(bx + r * 0.42)}" cy="${n(by + r * 0.46)}" r="${n(r * 0.16)}" fill="#3a0a0c" opacity=".8"/>`;
  }
  c.raw(layer, bunch);
}

/**
 * Lays a garland along a line. `at(t)` gives the point and the direction of the line for t from 0 to 1;
 * `girth(t)` how thick the garland is there (1 is full). Twigs are dealt in three depths, darkest first;
 * `extras` are the cones and berries, placed by hand.
 */
function garland(c, rand, { at, length, girth, extras }) {
  const along = (every, each) => {
    for (let s = rand() * every; s < length; s += every * (0.7 + rand() * 0.6)) each(s / length);
  };
  const side = () => (rand() < 0.5 ? -1 : 1);
  const spread = (t, depth, palette, reach, needle, every) =>
    along(every, (u) => {
      const p = at(u);
      const g = girth(u);
      if (g <= 0.05) return;
      // Twigs lean along the garland, some forwards and some back, and out to either side.
      const a = p.angle + (rand() < 0.5 ? 0 : Math.PI) + side() * (0.25 + rand() * 0.95);
      const off = (rand() - 0.5) * 9 * g;
      twig(c, rand, depth, palette, p.x - Math.sin(p.angle) * off, p.y + Math.cos(p.angle) * off, a, reach * g * (0.75 + rand() * 0.5), needle);
    });
  spread(0, "back", FIR_DARK, 27, 6.6, 3.1);
  spread(0, "mid", FIR, 24, 6.2, 2.9);
  along(21, (u) => {
    const p = at(u);
    const g = girth(u);
    if (g <= 0.3) return;
    const a = p.angle + (rand() < 0.5 ? 0 : Math.PI) + side() * (0.7 + rand() * 0.7);
    frosted(c, rand, "frost", p.x, p.y, a, 17 * g);
  });
  spread(0, "front", FIR_LIGHT, 17, 5.4, 7.5);
  for (const e of extras) {
    const p = at(e.t);
    const x = p.x - Math.sin(p.angle) * e.off;
    const y = p.y + Math.cos(p.angle) * e.off;
    if (e.kind === "cone") cone(c, rand, "extras", x, y - e.size * 0.4, e.turn, e.size);
    else berries(c, rand, "extras", x, y, e.count);
  }
  // A few light twigs over the cones' stems, so they sit in the garland and not on it.
  for (const e of extras.filter((x) => x.kind === "cone")) {
    const p = at(e.t);
    for (let k = 0; k < 3; k++) twig(c, rand, "over", FIR_LIGHT, p.x + (rand() - 0.5) * 10, p.y - Math.cos(p.angle) * e.off * 0.2 - 6 + (rand() - 0.5) * 6, p.angle + side() * (0.5 + rand() * 0.9) + (rand() < 0.5 ? 0 : Math.PI), 12 + rand() * 6, 5);
  }
}

const DEFS = `<radialGradient id="berry" cx=".36" cy=".32" r=".8"><stop offset="0" stop-color="#ff8a78"/><stop offset=".4" stop-color="#e3202a"/><stop offset="1" stop-color="#7c0a14"/></radialGradient>
<filter id="far" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation=".7"/></filter>
<filter id="cast" x="-10%" y="-20%" width="120%" height="150%"><feGaussianBlur in="SourceAlpha" stdDeviation="3.2"/><feOffset dy="4"/><feComponentTransfer><feFuncA type="linear" slope=".42"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;

const drawing = (c) =>
  `<g fill="none" stroke-linecap="round"><g filter="url(#far)" opacity=".95">${c.layer("back")}</g>${c.layer("mid")}${c.layer("frost")}${c.layer("front")}${c.layer("extras")}${c.layer("over")}</g>`;

async function save(name, width, height, body) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs>${DEFS}</defs><g filter="url(#cast)">${body}</g></svg>`;
  // Twice the size it is shown at, for sharp screens.
  await sharp(Buffer.from(svg), { density: 144 }).resize(width * 2, height * 2).webp({ quality: 84, alphaQuality: 90, effort: 6 }).toFile(join(out, name));
  console.log(name, `${width}×${height}`);
}

/** Twigs going out every way from one point: where the garland is tied up, it bunches. */
function bunch(c, rand, x, y, size) {
  for (const [layer, palette, count, reach] of [
    ["back", FIR_DARK, 9, 21],
    ["mid", FIR, 11, 18],
    ["front", FIR_LIGHT, 5, 13],
  ]) {
    for (let k = 0; k < count; k++) {
      const a = (k / count) * TAU + rand() * 0.6;
      twig(c, rand, layer, palette, x + (rand() - 0.5) * 5, y + (rand() - 0.5) * 5, a, reach * size * (0.75 + rand() * 0.5), 6);
    }
  }
  for (let k = 0; k < 3; k++) frosted(c, rand, "frost", x, y, (k / 3) * TAU + rand() * 1.4, 15 * size);
}

/*
 * The garland is made of whole pieces, each with clear space round it, so nothing is ever cut off:
 *   - a swag: the garland hanging between two hooks, thinner where it is tied and fullest in the middle;
 *   - a knot: the bunch where two swags meet on a hook;
 *   - an end: the bunch at the panel's corner with the garland's tail hanging down from it.
 * christmas.css puts as many swags side by side as the panel's width asks for, scaled to fit exactly.
 * Each piece has its hook at HOOK from the top, and the swag's hooks are PAD in from its sides.
 */
const HOOK = 34;
const PAD = 36;
const SPAN = 440;

/* ── A swag ────────────────────────────────────────────────────────────────────────────────────────── */
{
  const W = SPAN + PAD * 2;
  const H = 150;
  const SAG = 36;
  const c = canvas();
  const rand = seeded(1224);
  // A hanging rope's curve, near enough: lowest in the middle.
  const y = (t) => HOOK + SAG * 4 * t * (1 - t);
  garland(c, rand, {
    length: SPAN,
    at: (t) => ({ x: PAD + t * SPAN, y: y(t), angle: Math.atan2(y(t + 0.005) - y(t - 0.005), SPAN * 0.01) }),
    girth: (t) => 0.5 + 0.5 * Math.sin(Math.PI * t) ** 0.55,
    extras: [
      { kind: "berries", t: 0.09, off: 3, count: 4 },
      { kind: "cone", t: 0.2, off: 9, turn: -10, size: 29 },
      { kind: "berries", t: 0.31, off: -6, count: 5 },
      { kind: "berries", t: 0.43, off: 7, count: 4 },
      { kind: "cone", t: 0.52, off: 13, turn: 6, size: 34 },
      { kind: "berries", t: 0.63, off: -4, count: 6 },
      { kind: "cone", t: 0.79, off: 8, turn: 14, size: 28 },
      { kind: "berries", t: 0.9, off: 2, count: 4 },
    ],
  });
  await save("xmas-fir-swag.webp", W, H, drawing(c));
}

/* ── A knot ────────────────────────────────────────────────────────────────────────────────────────── */
{
  const W = 110;
  const H = 110;
  const c = canvas();
  const rand = seeded(606);
  bunch(c, rand, W / 2, HOOK, 1);
  cone(c, rand, "extras", W / 2 - 5, HOOK + 2, -8, 30);
  berries(c, rand, "extras", W / 2 + 13, HOOK + 5, 6);
  berries(c, rand, "extras", W / 2 - 16, HOOK - 4, 4);
  await save("xmas-fir-knot.webp", W, H, drawing(c));
}

/* ── An end ────────────────────────────────────────────────────────────────────────────────────────── */
{
  const W = 130;
  const H = 170;
  const TAIL = 92;
  const c = canvas();
  const rand = seeded(2512);
  bunch(c, rand, W / 2, HOOK, 1.05);
  // The tail hangs straight down with a slight curl, thinning to a tip.
  const x = (t) => W / 2 + 7 * Math.sin(t * 2.4) - 3 * t;
  garland(c, rand, {
    length: TAIL,
    at: (t) => ({ x: x(t), y: HOOK + 6 + TAIL * t, angle: Math.atan2(TAIL * 0.01, x(t + 0.005) - x(t - 0.005)) }),
    girth: (t) => 0.78 * (1 - t) ** 0.8 + 0.06,
    extras: [
      { kind: "berries", t: 0.3, off: -4, count: 4 },
      { kind: "berries", t: 0.62, off: 3, count: 3 },
    ],
  });
  cone(c, rand, "extras", W / 2 + 8, HOOK + 4, 12, 31);
  berries(c, rand, "extras", W / 2 - 14, HOOK + 2, 6);
  await save("xmas-fir-end.webp", W, H, drawing(c));
}
