"use client";

import { Snowflake } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

/** Where a person fills in a form or pays: nothing moves over those pages. */
const QUIET = ["/kolichka", "/porachka", "/plati"];

/** A visitor's own choice to stop the snow, kept on their device. */
const KEY = "snow-off";
const listeners = new Set<() => void>();

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

function isOff() {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

function setOff(off: boolean) {
  try {
    if (off) window.localStorage.setItem(KEY, "1");
    else window.localStorage.removeItem(KEY);
  } catch {
    // Private mode without storage: the choice lasts until the page is left.
  }
  for (const listener of listeners) listener();
}

/** Null on the server and until the page is live in the browser; then whether the visitor stopped the snow. */
function useSnowOff() {
  return useSyncExternalStore<boolean | null>(subscribe, isOff, () => null);
}

const LESS_MOTION = "(prefers-reduced-motion: reduce)";

function watchMotion(onChange: () => void) {
  const query = window.matchMedia(LESS_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** Whether the visitor asked their device for less motion; null until the page is live in the browser. */
function useLessMotion() {
  return useSyncExternalStore<boolean | null>(watchMotion, () => window.matchMedia(LESS_MOTION).matches, () => null);
}

/* ── The pictures ────────────────────────────────────────────────────────────────────────────────────
 * Every shape is drawn once into a small canvas of its own; each frame only stamps those pictures.
 */

function sheet(size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  return [canvas, canvas.getContext("2d")!] as const;
}

/**
 * A speck of snow, 10 units across its radius in a box of 32. `crisp` is how much of it is solid white:
 * little for one far away (a soft blur), most of it for one close by. Under it lies a warm shadow, a little
 * lower, so the speck shows on the beige page and on the white cards too.
 */
function speck(crisp: number) {
  const [canvas, c] = sheet(32);
  const shadow = c.createRadialGradient(16, 17.6, 0, 16, 17.6, 13);
  shadow.addColorStop(0, "rgba(120,82,62,.42)");
  shadow.addColorStop(0.55, "rgba(120,82,62,.2)");
  shadow.addColorStop(1, "rgba(120,82,62,0)");
  c.fillStyle = shadow;
  c.fillRect(0, 0, 32, 32);
  const snow = c.createRadialGradient(16, 15, 0, 16, 15, 10);
  snow.addColorStop(0, "#fff");
  snow.addColorStop(crisp, "#fff");
  snow.addColorStop(Math.min(0.97, crisp + (1 - crisp) * 0.55), "rgba(255,250,247,.6)");
  snow.addColorStop(1, "rgba(255,250,247,0)");
  c.fillStyle = snow;
  c.fillRect(0, 0, 32, 32);
  return canvas;
}

/** A flake right in front of the lens: large, out of focus, a glow of warm light. 25 units across its radius in a box of 64. */
function bokeh() {
  const [canvas, c] = sheet(64);
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 31);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.45, "rgba(255,252,250,.9)");
  g.addColorStop(0.72, "rgba(255,246,238,.45)");
  g.addColorStop(1, "rgba(255,246,238,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  return canvas;
}

/**
 * Six-armed crystals, drawn fine like cut glass: `[how far along the arm, how long]` for each pair of side
 * branches, and how far out the small six-sided plate in the middle reaches.
 */
const CRYSTALS: { plate: number; branches: number[][] }[] = [
  {
    plate: 0.2,
    branches: [
      [0.36, 0.2],
      [0.54, 0.33],
      [0.72, 0.22],
      [0.87, 0.11],
    ],
  },
  {
    plate: 0.3,
    branches: [
      [0.5, 0.24],
      [0.74, 0.3],
    ],
  },
  {
    plate: 0.14,
    branches: [
      [0.26, 0.15],
      [0.42, 0.26],
      [0.58, 0.34],
      [0.73, 0.23],
      [0.87, 0.12],
    ],
  },
];

const ARM = 50;
const BOX = 144;

/** One crystal in one paint, its arms `ARM` units long in a box of `BOX`. With `soft` only its blurred shadow is drawn. */
function crystal({ plate, branches }: (typeof CRYSTALS)[number], paint: string | CanvasGradient, width: number, soft = 0) {
  const [canvas, c] = sheet(BOX);
  // The shape itself lands outside the picture and only its shadow inside: Safari has no canvas blur filter.
  const aside = soft ? BOX * 3 : 0;
  c.translate(BOX / 2 - aside, BOX / 2);
  c.lineCap = "round";
  c.lineJoin = "round";
  c.strokeStyle = paint;
  if (soft) {
    c.shadowColor = paint as string;
    c.shadowBlur = soft;
    c.shadowOffsetX = aside;
  }
  for (let i = 0; i < 6; i++) {
    c.save();
    c.rotate((i * Math.PI) / 3);
    // The arm thins towards its tip.
    for (const [to, w] of [
      [1, 0.62],
      [0.74, 0.85],
      [0.46, 1.1],
    ]) {
      c.lineWidth = width * w;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(0, -ARM * to);
      c.stroke();
    }
    c.lineWidth = width * 0.68;
    c.beginPath();
    for (const [at, length] of branches) {
      const y = -ARM * at;
      const reach = ARM * length;
      for (const side of [-1, 1]) {
        c.moveTo(0, y);
        c.lineTo(side * reach * 0.866, y - reach * 0.5);
      }
    }
    // One side of the plate in the middle.
    c.moveTo(0, -ARM * plate);
    c.lineTo(ARM * plate * 0.866, -ARM * plate * 0.5);
    c.stroke();
    c.restore();
  }
  return canvas;
}

/** The gold of the strokes under the category names, light at the top left as if it caught the lamp. */
function gold() {
  const [, c] = sheet(1);
  const g = c.createLinearGradient(-ARM, -ARM, ARM, ARM);
  g.addColorStop(0, "#e2b871");
  g.addColorStop(0.5, "#c38a3e");
  g.addColorStop(1, "#9c6429");
  return g;
}

/* ── The fall ────────────────────────────────────────────────────────────────────────────────────── */

type Flake = {
  kind: "speck" | "bokeh" | "crystal";
  picture: number;
  x: number;
  y: number;
  /** Radius in pixels. */
  size: number;
  /** Pixels a second, downwards. */
  speed: number;
  alpha: number;
  /** How much of the wind it takes. */
  drift: number;
  /** Its own sway: how wide, how fast, where it started. */
  sway: number;
  pace: number;
  phase: number;
  turn: number;
  spin: number;
  /** Gold instead of white, like the strokes under the category names. */
  gilt: boolean;
  /** 1 in the open, near 0 while it passes over a title (see `titles`). */
  clear: number;
};

const rand = (min: number, max: number) => min + Math.random() * (max - min);

function make(kind: Flake["kind"], w: number, h: number): Flake {
  const base = { x: Math.random() * w, y: Math.random() * h, phase: rand(0, Math.PI * 2), turn: 0, spin: 0, gilt: false, clear: 1 };
  if (kind === "bokeh") {
    return { ...base, kind, picture: 0, size: rand(7, 16), speed: rand(115, 170), alpha: rand(0.1, 0.2), drift: 1.5, sway: rand(10, 22), pace: rand(0.5, 0.9) };
  }
  if (kind === "crystal") {
    // Few are near and large, most are small and further away.
    const z = Math.random() ** 1.6;
    return {
      ...base,
      kind,
      picture: Math.floor(Math.random() * CRYSTALS.length),
      size: (7.5 + z * 9.5) * (w < 768 ? 1 : 1.2),
      speed: 17 + z * 24,
      alpha: 0.82 + z * 0.18,
      gilt: Math.random() < 0.3,
      drift: 0.8,
      sway: rand(8, 20),
      pace: rand(0.4, 0.8),
      turn: rand(0, Math.PI * 2),
      spin: rand(0.06, 0.22) * (Math.random() < 0.5 ? -1 : 1),
    };
  }
  // Depth: most of the specks are far away.
  const z = Math.random() ** 1.7;
  return {
    ...base,
    kind,
    picture: Math.min(3, Math.floor(z * 4)),
    size: 0.9 + z * 2.6,
    speed: 20 + z * 70,
    alpha: 0.3 + z * 0.55,
    drift: 0.3 + z * 0.7,
    sway: 3 + z * 9,
    pace: rand(0.6, 1.5),
  };
}

/**
 * Where the words of the titles on screen are, in page coordinates. The crystals fade while they pass over
 * them, so a name can always be read; the small specks are too faint to matter.
 */
function titles(h: number) {
  const range = document.createRange();
  const found: { left: number; right: number; top: number; bottom: number }[] = [];
  for (const title of document.querySelectorAll("main h1, main h2, main h3")) {
    range.selectNodeContents(title);
    const box = range.getBoundingClientRect();
    if (box.width === 0 || box.bottom < -h / 2 || box.top > h * 1.5) continue;
    found.push({ left: box.left, right: box.right, top: box.top + window.scrollY, bottom: box.bottom + window.scrollY });
  }
  return found;
}

/** The snow itself: one canvas over the whole window. */
function Fall() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const c = canvas?.getContext("2d");
    if (!canvas || !c) return;

    const specks = [0.18, 0.36, 0.56, 0.78].map(speck);
    const lens = bokeh();
    const gilded = gold();
    const white = CRYSTALS.map((shape) => crystal(shape, "#fff", 5));
    const golden = CRYSTALS.map((shape) => crystal(shape, gilded, 4.2));
    const shades = CRYSTALS.map((shape) => crystal(shape, "rgb(104,64,42)", 7, 9));
    const flakes: Flake[] = [];
    let w = 0;
    let h = 0;
    let dpr = 1;

    const fit = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      // A phone's address bar sliding away changes the height a little: the flakes stay where they are.
      for (const f of flakes) if (w > 0) f.x *= width / w;
      w = width;
      h = height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const phone = w < 768;
      const want: Record<Flake["kind"], number> = {
        speck: Math.max(30, Math.min(80, Math.round((w * h) / 10000))),
        bokeh: phone ? 2 : 4,
        crystal: phone ? 7 : 16,
      };
      for (const kind of ["speck", "crystal", "bokeh"] as const) {
        let have = flakes.filter((f) => f.kind === kind).length;
        for (; have < want[kind]; have++) flakes.push(make(kind, w, h));
        for (let i = flakes.length - 1; i >= 0 && have > want[kind]; i--) {
          if (flakes[i].kind === kind) {
            flakes.splice(i, 1);
            have--;
          }
        }
      }
      // Far ones first, the lens flakes last, over everything.
      const order = { speck: 0, crystal: 1, bokeh: 2 };
      flakes.sort((a, b) => order[a.kind] - order[b.kind] || a.size - b.size);
    };
    fit();
    window.addEventListener("resize", fit);

    let frame = 0;
    let last = performance.now();
    let words: ReturnType<typeof titles> = [];
    let looked = -Infinity;
    let t = Math.random() * 100;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      t += dt;
      // One wind for all: slow gusts to one side and back, never quite the same twice.
      const wind = Math.sin(t * 0.13) * 17 + Math.sin(t * 0.047 + 1.7) * 12 + Math.sin(t * 0.41 + 0.4) * 4;

      if (now - looked > 600) {
        looked = now;
        words = titles(h);
      }
      const scrolled = window.scrollY;

      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, w, h);
      c.imageSmoothingQuality = "high";
      for (const f of flakes) {
        const edge = f.size * 3 + 4;
        f.y += f.speed * dt;
        f.x += wind * f.drift * dt;
        if (f.y - edge > h) {
          f.y = -edge;
          f.x = Math.random() * w;
        }
        if (f.x < -edge) f.x += w + edge * 2;
        else if (f.x > w + edge) f.x -= w + edge * 2;
        const x = f.x + Math.sin(t * f.pace + f.phase) * f.sway;

        c.globalAlpha = f.alpha;
        if (f.kind === "speck") {
          const side = f.size * 3.2;
          c.drawImage(specks[f.picture], x - side / 2, f.y - side * 0.47, side, side);
        } else if (f.kind === "bokeh") {
          const side = f.size * 2.56;
          c.drawImage(lens, x - side / 2, f.y - side / 2, side, side);
        } else {
          const near = f.size + 8;
          const y = f.y + scrolled;
          const over = words.some((b) => x > b.left - near && x < b.right + near && y > b.top - near && y < b.bottom + near);
          f.clear += ((over ? 0.06 : 1) - f.clear) * Math.min(1, dt * 5);
          f.turn += f.spin * dt;
          // It tips slowly as it falls, so it is seen a little from the side now and then.
          const tip = 0.8 + Math.cos(t * f.pace * 0.8 + f.phase) * 0.2;
          const cos = Math.cos(f.turn) * dpr;
          const sin = Math.sin(f.turn) * dpr;
          const half = (f.size * BOX) / 2 / ARM;
          const stamp = (picture: HTMLCanvasElement, lower: number, alpha: number) => {
            c.globalAlpha = f.alpha * f.clear * alpha;
            c.setTransform(cos * tip, sin * tip, -sin, cos, x * dpr, (f.y + lower) * dpr);
            c.drawImage(picture, -half, -half, half * 2, half * 2);
          };
          stamp(shades[f.picture], f.size * 0.14, f.gilt ? 0.25 : 0.62);
          stamp((f.gilt ? golden : white)[f.picture], 0, 1);
          c.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
      }
      c.globalAlpha = 1;
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", fit);
    };
  }, []);

  return <canvas ref={ref} className="xmas-snow" aria-hidden />;
}

/** True a moment after the page has loaded: the snow must not take a slow phone's time from the page itself. */
function useSettled() {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    let timer = 0;
    const wait = () => {
      timer = window.setTimeout(() => setSettled(true), 1500);
    };
    if (document.readyState === "complete") wait();
    else window.addEventListener("load", wait, { once: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("load", wait);
    };
  }, []);
  return settled;
}

/** Snow over the shop's pages. It takes no clicks and is hidden from screen readers. */
export function Snow() {
  const pathname = usePathname();
  const off = useSnowOff();
  const lessMotion = useLessMotion();
  const settled = useSettled();
  if (!settled || off !== false || lessMotion !== false || QUIET.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null;
  return <Fall />;
}

/** In the footer: stops the snow for this visitor, and brings it back. */
export function SnowToggle({ className = "" }: { className?: string }) {
  const off = useSnowOff();
  return (
    <button type="button" onClick={() => setOff(!off)} aria-pressed={off === true} className={className}>
      <Snowflake className="h-4 w-4" aria-hidden />
      {off ? "Пусни снега" : "Спри снега"}
    </button>
  );
}
