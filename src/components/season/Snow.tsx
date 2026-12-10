"use client";

import { Snowflake } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";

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
 * little for one far away (a soft blur), most of it for one close by. Under it lies a grey-blue shadow, a
 * little lower, so the speck shows on the shop's white cards too.
 */
function speck(crisp: number) {
  const [canvas, c] = sheet(32);
  const shadow = c.createRadialGradient(16, 17.6, 0, 16, 17.6, 13);
  shadow.addColorStop(0, "rgba(96,122,158,.5)");
  shadow.addColorStop(0.55, "rgba(96,122,158,.28)");
  shadow.addColorStop(1, "rgba(96,122,158,0)");
  c.fillStyle = shadow;
  c.fillRect(0, 0, 32, 32);
  const snow = c.createRadialGradient(16, 15, 0, 16, 15, 10);
  snow.addColorStop(0, "#fff");
  snow.addColorStop(crisp, "#fff");
  snow.addColorStop(Math.min(0.97, crisp + (1 - crisp) * 0.55), "rgba(238,245,253,.55)");
  snow.addColorStop(1, "rgba(238,245,253,0)");
  c.fillStyle = snow;
  c.fillRect(0, 0, 32, 32);
  return canvas;
}

/** A flake right in front of the lens: large, out of focus, with a cool rim. 25 units across its radius in a box of 64. */
function bokeh() {
  const [canvas, c] = sheet(64);
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 31);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.45, "rgba(244,249,255,.9)");
  g.addColorStop(0.72, "rgba(176,203,236,.55)");
  g.addColorStop(1, "rgba(150,184,226,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  return canvas;
}

/** Six-armed crystals with side branches: `[how far along the arm, how long]` for each pair of branches. */
const CRYSTALS = [
  [
    [0.34, 0.2],
    [0.58, 0.3],
    [0.8, 0.19],
  ],
  [
    [0.42, 0.34],
    [0.7, 0.24],
  ],
  [
    [0.28, 0.16],
    [0.48, 0.27],
    [0.68, 0.2],
    [0.86, 0.12],
  ],
];

/** A crystal with a faint cold glow, its arms 34 units long in a box of 96. */
function crystal(branches: number[][]) {
  const [canvas, c] = sheet(96);
  const arm = 34;
  c.lineCap = "round";
  c.lineJoin = "round";
  const draw = () => {
    for (let i = 0; i < 6; i++) {
      c.save();
      c.translate(48, 48);
      c.rotate((i * Math.PI) / 3);
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(0, -arm);
      for (const [at, length] of branches) {
        const y = -arm * at;
        const reach = arm * length;
        for (const side of [-1, 1]) {
          c.moveTo(0, y);
          c.lineTo(side * reach * 0.82, y - reach * 0.58);
        }
      }
      c.stroke();
      c.restore();
    }
  };
  // An ice-blue line with a glow, then a thin white one over it: it reads on white and on dark.
  c.strokeStyle = "rgba(140,188,236,.75)";
  c.lineWidth = 7;
  c.shadowColor = "rgba(110,170,236,.95)";
  c.shadowBlur = 9;
  draw();
  c.shadowBlur = 0;
  c.strokeStyle = "#fff";
  c.lineWidth = 3.6;
  draw();
  c.fillStyle = "#fff";
  c.beginPath();
  c.arc(48, 48, 3.4, 0, Math.PI * 2);
  c.fill();
  return canvas;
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
};

const rand = (min: number, max: number) => min + Math.random() * (max - min);

function make(kind: Flake["kind"], w: number, h: number): Flake {
  const base = { x: Math.random() * w, y: Math.random() * h, phase: rand(0, Math.PI * 2), turn: 0, spin: 0 };
  if (kind === "bokeh") {
    return { ...base, kind, picture: 0, size: rand(7, 16), speed: rand(115, 170), alpha: rand(0.1, 0.2), drift: 1.5, sway: rand(10, 22), pace: rand(0.5, 0.9) };
  }
  if (kind === "crystal") {
    return {
      ...base,
      kind,
      picture: Math.floor(Math.random() * CRYSTALS.length),
      size: rand(6, 12),
      speed: rand(28, 52),
      alpha: rand(0.78, 0.96),
      drift: 0.8,
      sway: rand(8, 20),
      pace: rand(0.4, 0.8),
      turn: rand(0, Math.PI * 2),
      spin: rand(0.12, 0.42) * (Math.random() < 0.5 ? -1 : 1),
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

/** The snow itself: one canvas over the whole window. */
function Fall() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const c = canvas?.getContext("2d");
    if (!canvas || !c) return;

    const specks = [0.18, 0.36, 0.56, 0.78].map(speck);
    const lens = bokeh();
    const crystals = CRYSTALS.map(crystal);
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
        crystal: phone ? 3 : 5,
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
    let t = Math.random() * 100;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      t += dt;
      // One wind for all: slow gusts to one side and back, never quite the same twice.
      const wind = Math.sin(t * 0.13) * 17 + Math.sin(t * 0.047 + 1.7) * 12 + Math.sin(t * 0.41 + 0.4) * 4;

      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, w, h);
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
          f.turn += f.spin * dt;
          const cos = Math.cos(f.turn) * dpr;
          const sin = Math.sin(f.turn) * dpr;
          c.setTransform(cos, sin, -sin, cos, x * dpr, f.y * dpr);
          const half = f.size * 1.41;
          c.drawImage(crystals[f.picture], -half, -half, half * 2, half * 2);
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

/** Snow over the shop's pages. It takes no clicks and is hidden from screen readers. */
export function Snow() {
  const pathname = usePathname();
  const off = useSnowOff();
  const lessMotion = useLessMotion();
  if (off !== false || lessMotion !== false || QUIET.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null;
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
