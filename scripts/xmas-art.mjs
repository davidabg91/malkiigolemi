// Draws the Christmas decoration's pictures into /public: the snow that lies on panels, the snowflakes
// and the baubles. Run by hand after changing a shape:  node scripts/xmas-art.mjs
// The files it writes are committed; nothing runs this at build time.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const n = (v) => String(Math.round(v * 100) / 100);

/* ── Snow lying on a panel ───────────────────────────────────────────────────────────────────────────
 * One picture in three parts: a left end, a middle that repeats, a right end. CSS uses it as a
 * `border-image`, which repeats the middle a whole number of times, so the drift fits a panel of any width.
 * The middle's outline is made of waves that fit its width exactly: where one copy ends the next begins
 * at the same height and slope.
 */
function drift({ name, cap, tile, height, ground, body, waves, lip, drips, glints }) {
  const width = cap * 2 + tile;
  const TAU = Math.PI * 2;
  // x is measured from the start of the middle; the ends lie at negative x and beyond `tile`.
  const top = (x) => body + waves.reduce((sum, [k, amp, phase]) => sum + amp * Math.sin((TAU * k * x) / tile + phase), 0);
  const drip = (x) => {
    const t = ((x % tile) + tile) % tile;
    return (
      lip +
      drips.reduce((sum, [at, depth, half]) => {
        const d = Math.min(Math.abs(t - at), tile - Math.abs(t - at));
        return sum + depth * Math.exp(-((d / half) ** 2));
      }, 0)
    );
  };
  // The tips stop a little short of the picture's edge, so their shadow is not cut.
  const inset = 2.5;
  const from = -cap + inset;
  const to = tile + cap - inset;
  // The ends are rounded off like a quarter of an ellipse: steep at the very tip, level where they meet the middle.
  const along = (x) => (x < 0 ? (x - from) / (0 - from) : x > tile ? (to - x) / (to - tile) : 1);
  const round = (x) => Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, along(x))) ** 2));

  const step = 2;
  const upper = [];
  const lower = [];
  for (let x = from; x <= to + 0.001; x += step) {
    upper.push([x + cap, ground - top(x) * round(x)]);
    lower.push([x + cap, ground + drip(x) * round(x)]);
  }
  const ring = [...upper, ...lower.reverse()];
  // A smooth closed outline: every point is a control point, the curve passes through the midpoints.
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let d = "";
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const m = mid(a, b);
    d += i === 0 ? `M${n(mid(ring[ring.length - 1], a)[0])} ${n(mid(ring[ring.length - 1], a)[1])}` : "";
    d += `Q${n(a[0])} ${n(a[1])} ${n(m[0])} ${n(m[1])}`;
  }
  d += "Z";

  // Small four-pointed glints where the light catches the snow.
  const star = ([x, y, r]) => {
    const cx = x + cap;
    const k = r * 0.24;
    return `M${n(cx)} ${n(y - r)}L${n(cx + k)} ${n(y - k)}L${n(cx + r)} ${n(y)}L${n(cx + k)} ${n(y + k)}L${n(cx)} ${n(y + r)}L${n(cx - k)} ${n(y + k)}L${n(cx - r)} ${n(y)}L${n(cx - k)} ${n(y - k)}Z`;
  };

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<defs>
<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="#fafcff"/><stop offset="1" stop-color="#dfeaf6"/></linearGradient>
<filter id="b" x="-5%" y="-40%" width="110%" height="200%"><feGaussianBlur stdDeviation="${n(height / 22)}"/></filter>
</defs>
<path d="${d}" transform="translate(0 ${n(height / 11)})" fill="#12304d" opacity=".2" filter="url(#b)"/>
<path d="${d}" transform="translate(0 ${n(height / 26)})" fill="#a9c3dc"/>
<path d="${d}" fill="url(#s)"/>
<path d="${glints.map(star).join("")}" fill="#9cc8f2"/>
</svg>
`;
  writeFileSync(join(out, name), svg);
  console.log(name, `${width}×${height}`, "ends", cap, "middle", tile, "ground at", ground);
}

// On cards and category tiles.
drift({
  name: "xmas-drift-s.svg",
  cap: 28,
  tile: 96,
  height: 34,
  ground: 19,
  body: 10.5,
  waves: [
    [1, 2.6, 0.6],
    [2, 1.5, 2.1],
    [3, 0.7, 4.0],
  ],
  lip: 2.4,
  drips: [
    [20, 6.5, 6],
    [61, 3.6, 8],
  ],
  glints: [
    [14, 13.5, 2.2],
    [52, 12, 1.7],
    [84, 15, 2.4],
    [-12, 16, 1.6],
    [108, 15.5, 1.8],
  ],
});

// On the wide panels.
drift({
  name: "xmas-drift-l.svg",
  cap: 46,
  tile: 340,
  height: 50,
  ground: 28,
  body: 15,
  waves: [
    [1, 3.4, 0.4],
    [2, 2.6, 2.3],
    [3, 2.0, 5.1],
    [5, 1.1, 1.2],
    [7, 0.6, 3.3],
  ],
  lip: 3,
  drips: [
    [34, 9, 7],
    [58, 4, 10],
    [128, 6, 13],
    [186, 11, 7],
    [203, 5, 6],
    [262, 5, 15],
    [311, 8, 6.5],
  ],
  glints: [
    [22, 18, 2.6],
    [76, 14, 2.0],
    [118, 21, 3.0],
    [171, 16, 2.2],
    [236, 20, 2.8],
    [290, 15, 2.0],
    [326, 22, 2.4],
    [-20, 22, 2.0],
    [362, 23, 2.2],
  ],
});

/* ── Snowflakes ──────────────────────────────────────────────────────────────────────────────────────
 * Six-armed crystals: one arm is drawn, then turned five times. Each is drawn twice: a wider ice-blue
 * line under a thin white one, so the same flake reads on the shop's white cards and on its dark panels.
 */
const ARMS = {
  // A fern-like dendrite.
  "xmas-flake-1.svg": "M24 24V3.5M24 9.5l-4.4-4.2M24 9.5l4.4-4.2M24 15l-6.2-5.4M24 15l6.2-5.4M24 20l-3.6-3M24 20l3.6-3",
  // A plate with pointed tips.
  "xmas-flake-2.svg": "M24 24V10M24 3l2.6 3.8L24 10.6 21.4 6.8zM24 15.5l-4.2-3.2M24 15.5l4.2-3.2M18.8 21l5.2-3 5.2 3",
  // A plain star with short barbs.
  "xmas-flake-3.svg": "M24 24V4M24 8.5l-3.2-2.6M24 8.5l3.2-2.6M24 13.5l-4.6-3.2M24 13.5l4.6-3.2M24 18.5l-2.8-2M24 18.5l2.8-2",
};
const turns = [0, 60, 120, 180, 240, 300].map((deg) => `<use href="#a" transform="rotate(${deg} 24 24)"/>`).join("");
for (const [name, arm] of Object.entries(ARMS)) {
  writeFileSync(
    join(out, name),
    `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48" fill="none" stroke-linecap="round" stroke-linejoin="round">
<defs><path id="a" d="${arm}"/></defs>
<g stroke="#86b6e2" stroke-width="3.4" opacity=".9">${turns}</g>
<g stroke="#fff" stroke-width="1.5">${turns}</g>
<circle cx="24" cy="24" r="1.6" fill="#fff"/>
</svg>
`,
  );
  console.log(name);
}

// The same dendrite as one pale line: a watermark behind the category tiles.
writeFileSync(
  join(out, "xmas-flake-mark.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 48 48" fill="none" stroke-linecap="round" stroke-linejoin="round">
<defs><path id="a" d="M24 24V2.5M24 8l-5-4.6M24 8l5-4.6M24 13l-6.8-5.8M24 13l6.8-5.8M24 18.5l-5-4.2M24 18.5l5-4.2"/></defs>
<g stroke="#7fb0de" stroke-width=".7" stroke-opacity=".2">${turns}</g>
</svg>
`,
);
console.log("xmas-flake-mark.svg");

/* ── Baubles ─────────────────────────────────────────────────────────────────────────────────────────
 * A glass ball with its gold cap and loop. On the home page the round arrow of a category tile becomes one.
 */
const BAUBLES = {
  red: ["#ff8f80", "#e0272b", "#8e0f1c"],
  green: ["#7fe0a6", "#1f9d5c", "#0c5a35"],
  gold: ["#ffe9a3", "#f0ae22", "#a86a07"],
  blue: ["#9fd0ff", "#2f7fe0", "#143f8f"],
};
for (const [name, [light, colour, dark]] of Object.entries(BAUBLES)) {
  writeFileSync(
    join(out, `xmas-bauble-${name}.svg`),
    `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="96" viewBox="0 0 80 96">
<defs>
<radialGradient id="g" cx=".34" cy=".3" r=".8"><stop offset="0" stop-color="${light}"/><stop offset=".5" stop-color="${colour}"/><stop offset="1" stop-color="${dark}"/></radialGradient>
<linearGradient id="c" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#b9861f"/><stop offset=".45" stop-color="#ffe59a"/><stop offset="1" stop-color="#a87412"/></linearGradient>
</defs>
<circle cx="40" cy="8" r="5" fill="none" stroke="#c9972d" stroke-width="2.2"/>
<rect x="31" y="11" width="18" height="9" rx="2.5" fill="url(#c)"/>
<circle cx="40" cy="56" r="38" fill="url(#g)"/>
<path d="M12 44a30 30 0 0 1 30-23" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".5"/>
<ellipse cx="27" cy="39" rx="6" ry="9" transform="rotate(38 27 39)" fill="#fff" opacity=".42"/>
<circle cx="40" cy="56" r="38" fill="none" stroke="${dark}" stroke-width="1.2" opacity=".5"/>
</svg>
`,
  );
  console.log(`xmas-bauble-${name}.svg`);
}

/* ── String lights ───────────────────────────────────────────────────────────────────────────────────
 * Glass bulbs of the old pointed kind in a green socket. Each is drawn lit: a hot centre fading through
 * the glass's colour to a darker rim, the socket's shadow in the neck, a streak where the room is
 * reflected. One file per colour (the lights round a panel place them one by one), and the garland: a
 * wire sagging between its hooks with five bulbs on it, as a strip that repeats sideways.
 */
const LAMPS = {
  red: { core: "#fff1dc", mid: "#ff4632", rim: "#9f0c15", halo: "#ff5a45" },
  yellow: { core: "#fffcdf", mid: "#ffc71f", rim: "#a96500", halo: "#ffd246" },
  green: { core: "#efffe3", mid: "#2bd15e", rim: "#086329", halo: "#45e07a" },
  blue: { core: "#e8f5ff", mid: "#2c8bff", rim: "#093a9e", halo: "#4fa3ff" },
  orange: { core: "#fff4de", mid: "#ff8419", rim: "#a13f00", halo: "#ff9638" },
};
const LAMP_ORDER = Object.keys(LAMPS);

// The bulb's own canvas is 28 × 50 with the top of the socket at (14, 0) and the glass's middle at (14, 29).
const GLASS = "M9.6 13.5C5.4 17.5 3.4 22.5 3.4 28C3.4 36 9 42.2 14 48.5C19 42.2 24.6 36 24.6 28C24.6 22.5 22.6 17.5 18.4 13.5Z";

const lampDefs = (names) => `<linearGradient id="sock" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#0b3320"/><stop offset=".3" stop-color="#318058"/><stop offset=".58" stop-color="#1a5237"/><stop offset="1" stop-color="#062113"/></linearGradient>
<linearGradient id="neck" gradientUnits="userSpaceOnUse" x1="0" y1="13.5" x2="0" y2="23"><stop offset="0" stop-color="#000" stop-opacity=".5"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>
<filter id="soft" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="1.8"/></filter>
${names
  .map((name) => {
    const c = LAMPS[name];
    return `<radialGradient id="g-${name}" gradientUnits="userSpaceOnUse" cx="14" cy="29" r="19"><stop offset="0" stop-color="${c.core}"/><stop offset=".17" stop-color="${c.core}"/><stop offset=".5" stop-color="${c.mid}"/><stop offset=".86" stop-color="${c.rim}"/><stop offset="1" stop-color="${c.rim}"/></radialGradient>
<radialGradient id="h-${name}"><stop offset="0" stop-color="${c.halo}" stop-opacity=".9"/><stop offset=".35" stop-color="${c.halo}" stop-opacity=".42"/><stop offset="1" stop-color="${c.halo}" stop-opacity="0"/></radialGradient>`;
  })
  .join("\n")}`;

const lamp = (name) => `<rect x="7.6" y="1" width="12.8" height="13" rx="2" fill="url(#sock)"/>
<path d="M7.6 5.4h12.8M7.6 9.2h12.8" stroke="#041a0e" stroke-opacity=".6" stroke-width=".9"/>
<rect x="6.7" y="12.4" width="14.6" height="2.8" rx="1.4" fill="#0a2e1c"/>
<path d="${GLASS}" fill="url(#g-${name})"/>
<path d="${GLASS}" fill="url(#neck)"/>
<ellipse cx="14" cy="28.5" rx="3.6" ry="6.4" fill="#fff" opacity=".82" filter="url(#soft)"/>
<path d="M7.7 25.5c.3-3.4 1.7-6.2 3.9-8.1" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" opacity=".85"/>
<circle cx="8.2" cy="29.6" r=".95" fill="#fff" opacity=".65"/>
<path d="M21.7 33c-.9 3.2-2.7 5.9-4.8 8.3" fill="none" stroke="#fff" stroke-width="1.2" stroke-linecap="round" opacity=".24"/>
<path d="${GLASS}" fill="none" stroke="${LAMPS[name].rim}" stroke-opacity=".55" stroke-width=".7"/>`;

for (const name of LAMP_ORDER) {
  writeFileSync(
    join(out, `xmas-bulb-${name}.svg`),
    `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="50" viewBox="0 0 28 50">
<defs>
${lampDefs([name])}
</defs>
${lamp(name)}
</svg>
`,
  );
  console.log(`xmas-bulb-${name}.svg`);
}

// The garland strip: hooks at both ends and in the middle, the wire sagging between them.
const STRIP = { width: 230, height: 66, top: 3.5, sag: 8.5, scale: 0.47 };
const wireY = (x) => {
  const half = STRIP.width / 2;
  const u = (((x % half) + half) % half) / half;
  return STRIP.top + STRIP.sag * (1 - (2 * u - 1) ** 2);
};
const wireSlope = (x) => (wireY(x + 0.5) - wireY(x - 0.5)) / 1;
// Where each bulb hangs, with a little lean of its own on top of the wire's.
const HUNG = LAMP_ORDER.map((name, i) => {
  const x = STRIP.width / 10 + (i * STRIP.width) / 5;
  const lean = [5, -7, 3, 8, -4][i];
  const turn = (Math.atan(wireSlope(x)) * 180) / Math.PI * 0.7 + lean;
  const rad = (turn * Math.PI) / 180;
  const y = wireY(x);
  // The middle of the glass, for the glow: 29 units down the bulb's own axis.
  const reach = 29 * STRIP.scale;
  return { name, x, y, turn, cx: x - Math.sin(rad) * reach, cy: y - 1 + Math.cos(rad) * reach };
});
let wire = "";
for (let x = 0; x <= STRIP.width; x += 2.5) wire += `${x === 0 ? "M" : "L"}${n(x)} ${n(wireY(x))}`;

// A bulb near one end of the strip throws its light over the join: drawn in the neighbouring copies too,
// the light is whole wherever the strip repeats.
const wrapped = (draw) => [-STRIP.width, 0, STRIP.width].map((dx) => `<g transform="translate(${dx} 0)">${draw}</g>`).join("");

const strip = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${STRIP.width}" height="${STRIP.height}" viewBox="0 0 ${STRIP.width} ${STRIP.height}">
<defs>
${lampDefs(LAMP_ORDER)}
</defs>
${body}
</svg>
`;

// Lit and steady: a soft halo behind every bulb, the wire, the bulbs.
writeFileSync(
  join(out, "xmas-garland.svg"),
  strip(
    `${wrapped(HUNG.map((b) => `<circle cx="${n(b.cx)}" cy="${n(b.cy)}" r="18" fill="url(#h-${b.name})" opacity=".55"/>`).join(""))}
<path d="${wire}" fill="none" stroke="#0e2f20" stroke-width="2.3" stroke-linecap="round"/>
<path d="${wire}" fill="none" stroke="#3a8a62" stroke-width=".7" stroke-linecap="round" transform="translate(0 -.55)" opacity=".8"/>
${HUNG.map((b) => `<g transform="translate(${n(b.x)} ${n(b.y - 1)}) rotate(${n(b.turn)}) scale(${STRIP.scale}) translate(-14 0)">${lamp(b.name)}</g>`).join("\n")}`,
  ),
);
console.log("xmas-garland.svg");

// Two more strips with nothing but extra light on some of the bulbs. Faded in and out over the steady
// strip, each at its own pace, they make the bulbs brighten and settle unevenly, as real ones do.
const FLARES = { a: [0, 3], b: [1, 4, 2] };
for (const [key, which] of Object.entries(FLARES)) {
  writeFileSync(
    join(out, `xmas-garland-${key}.svg`),
    strip(
      wrapped(
        which
          .map((i) => HUNG[i])
          .map(
            (b) =>
              `<circle cx="${n(b.cx)}" cy="${n(b.cy)}" r="26" fill="url(#h-${b.name})"/><ellipse cx="${n(b.cx)}" cy="${n(b.cy)}" rx="3.6" ry="6" transform="rotate(${n(b.turn)} ${n(b.cx)} ${n(b.cy)})" fill="#fff" opacity=".42" filter="url(#soft)"/>`,
          )
          .join(""),
      ),
    ),
  );
  console.log(`xmas-garland-${key}.svg`);
}
