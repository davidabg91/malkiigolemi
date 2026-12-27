"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";

/*
 * Snow lying on the top edge of whatever this is put in: a product card, a category button, a panel.
 * The drift is drawn for the element's own width and corner radius, measured in the browser and drawn
 * again when they change. Its shape comes from a seed taken from the element's link or text, so it is
 * uneven, different on every element, and the same after a reload.
 * Without the decoration (`xmas-caps` on the layout, see christmas.css) the holder is not displayed and
 * nothing is measured or drawn.
 */

const n = (v: number) => String(Math.round(v * 10) / 10);

/** Random numbers that repeat for the same seed. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

type Glint = { x: number; y: number; r: number; delay: number; time: number };
type Shade = { cx: number; cy: number; rx: number; ry: number };

/**
 * The drift for an element `w` wide with corners of radius `r`. x runs along the element's top edge
 * from its left side, y is down from that edge. `thin` is the lighter cover for small things.
 */
function drift(w: number, radius: number, seed: number, thin: boolean) {
  const rnd = seeded(seed);
  const between = (min: number, max: number) => min + rnd() * (max - min);
  const k = thin ? 0.4 : 1;
  const r = Math.max(0, Math.min(radius, w / 2));

  // Round a corner the snow goes down with the arc, this deep at most; it starts 2px outside the
  // element's outline at that depth.
  const deep = Math.min(r, thin ? 3.9 : 6.5);
  const inset = r > 0 ? r - Math.sqrt(r * r - (r - deep) * (r - deep)) : 0;
  const x0 = inset - 2;
  const x1 = w - inset + 2;
  const span = x1 - x0;
  const drop = (x: number) => {
    const e = Math.min(x, w - x);
    if (e >= r) return 0;
    if (e <= inset) return deep;
    return r - Math.sqrt(r * r - (r - e) * (r - e));
  };

  // The top: a body, four waves of different lengths, and a few heaps.
  const waves = [
    [between(62, 86), 1.15],
    [between(36, 54), 0.8],
    [between(22, 31), 0.5],
    [between(16, 20), 0.3],
  ].map(([period, amp]) => [period, amp, between(0, Math.PI * 2)]);
  const heapCount = Math.max(1, Math.round(span / 75));
  const heaps = Array.from({ length: heapCount }, (_, i) => ({
    at: x0 + ((i + between(0.25, 0.75)) * span) / heapCount,
    height: between(2.4, 6),
    half: Math.min(between(12, 22), span / 3.5),
  }));
  const top = (x: number) => {
    let t = 7.6;
    for (const [period, amp, phase] of waves) t += amp * Math.sin((Math.PI * 2 * x) / period + phase);
    for (const h of heaps) t += h.height * Math.exp(-(((x - h.at) / h.half) ** 2));
    return Math.max(4.5, t) * k;
  };

  // The front edge: just under the element's edge, with rounded tongues where the snow has slipped.
  const tongueCount = Math.max(1, Math.round(span / 24));
  const tongues = Array.from({ length: tongueCount }, (_, i) => ({
    at: x0 + ((i + between(0.2, 0.8)) * span) / tongueCount,
    // Mostly shallow, now and then a long one.
    depth: (2 + 8 * rnd() ** 2.4) * k,
    half: between(5, 12),
  }));
  const lie = thin ? 1.1 : 1.7;
  const bottom = (x: number) => {
    let hang = 0;
    for (const t of tongues) {
      const u = (x - t.at) / t.half;
      if (u > -1 && u < 1) hang = Math.max(hang, t.depth * (1 - u * u) ** 0.62);
    }
    return lie + hang;
  };

  // The ends are rounded like a quarter of a circle, not drawn out to a point.
  const endTop = Math.min(thin ? 5.5 : 10, span / 4);
  const endBottom = Math.min(thin ? 4 : 7, span / 4);
  const round = (x: number, size: number) => {
    const u = Math.min(1, Math.min(x - x0, x1 - x) / size);
    return Math.sqrt(Math.max(0, 1 - (1 - u) ** 2));
  };
  const upperY = (x: number) => drop(x) - top(x) * round(x, endTop);
  const lowerY = (x: number) => drop(x) + bottom(x) * round(x, endBottom);

  const steps = Math.max(8, Math.ceil(span / 1.2));
  const upper: string[] = [];
  const lower: string[] = [];
  let highest = 0;
  let lowest = 0;
  for (let i = 0; i <= steps; i++) {
    const x = x0 + (span * i) / steps;
    const up = upperY(x);
    const down = lowerY(x);
    highest = Math.min(highest, up);
    lowest = Math.max(lowest, down);
    upper.push(`${n(x)} ${n(up)}`);
    lower.push(`${n(x)} ${n(down)}`);
  }

  // A soft shadow on the side of each heap away from the light.
  const shades: Shade[] = heaps.map((h) => {
    const cx = h.at + h.half * 0.95;
    const t = top(Math.min(x1, cx));
    return { cx, cy: drop(cx) - t * 0.4, rx: h.half * 0.8, ry: Math.max(1.5, t * 0.5) };
  });

  const glintCount = thin || w < 150 ? 2 : 3;
  const glints: Glint[] = Array.from({ length: glintCount }, (_, i) => {
    const x = x0 + endTop + ((i + between(0.2, 0.8)) * (span - endTop * 2)) / glintCount;
    return {
      x,
      y: drop(x) - top(x) * between(0.5, 0.72),
      r: thin ? between(1.5, 2) : between(2.1, 3.1),
      delay: -between(0, 4.6),
      time: 4.6 * between(0.86, 1.2),
    };
  });

  return {
    shape: `M${upper.join("L")}L${lower.reverse().join("L")}Z`,
    upper: `M${upper.join("L")}`,
    lower: `M${lower.reverse().join("L")}`,
    shades,
    glints,
    box: { x: x0 - 2, y: highest - 2, width: span + 4, height: lowest - highest + 4 },
    k: thin ? 0.55 : 1,
  };
}

/** A small four-pointed star in a box of 2r. */
const star = (r: number) => {
  const q = r * 0.22;
  return `M${n(r)} 0L${n(r + q)} ${n(r - q)}L${n(r * 2)} ${n(r)}L${n(r + q)} ${n(r + q)}L${n(r)} ${n(r * 2)}L${n(r - q)} ${n(r + q)}L0 ${n(r)}L${n(r - q)} ${n(r - q)}Z`;
};

function px(value: string, w: number, h: number) {
  const first = value.split(" ")[0];
  const v = Number.parseFloat(first);
  if (!Number.isFinite(v)) return 0;
  return Math.min(first.endsWith("%") ? (v / 100) * w : v, w / 2, h / 2);
}

type Measured = { w: number; r: number; left: number; top: number; seed: number };

export function SnowCap({ thin = false }: { thin?: boolean }) {
  const holder = useRef<HTMLSpanElement>(null);
  const [at, setAt] = useState<Measured | null>(null);

  useEffect(() => {
    const span = holder.current;
    const host = span?.parentElement;
    if (!span || !host) return;
    const measure = () => {
      if (getComputedStyle(span).display === "none") return setAt(null);
      const w = host.offsetWidth;
      const h = host.offsetHeight;
      if (w < 24) return setAt(null);
      let r = px(getComputedStyle(host).borderTopLeftRadius, w, h);
      // A wrapper round a panel that clips its own content: the corners are the panel's.
      if (!r) {
        const inner = Array.from(host.children).find((c) => c !== span && c instanceof HTMLElement && c.offsetWidth > w - 4);
        if (inner) r = px(getComputedStyle(inner).borderTopLeftRadius, w, h);
      }
      const link = host.getAttribute("href") ?? host.querySelector("a")?.getAttribute("href");
      const seed = hash(link ?? (host.textContent ?? "").slice(0, 80));
      const next = { w, r: Math.round(r * 2) / 2, left: -host.clientLeft, top: -host.clientTop, seed };
      setAt((was) => (was && was.w === next.w && was.r === next.r && was.left === next.left && was.top === next.top && was.seed === next.seed ? was : next));
    };
    // Fires once at the start, when either changes size, and when the decoration's class shows the holder.
    const watch = new ResizeObserver(measure);
    // Only near the screen: a long list has hundreds of cards, and snow with moving glints on all of them would make
    // a phone slow.
    const near = new IntersectionObserver(
      (seen) => {
        if (seen.at(-1)?.isIntersecting) {
          watch.observe(host);
          watch.observe(span);
        } else {
          watch.disconnect();
          setAt(null);
        }
      },
      { rootMargin: "600px 400px" },
    );
    near.observe(host);
    return () => {
      near.disconnect();
      watch.disconnect();
    };
  }, []);

  const art = useMemo(() => (at ? drift(at.w, at.r, at.seed, thin) : null), [at, thin]);
  const id = at ? `sc${at.seed.toString(36)}${at.w}` : "";

  return (
    <span ref={holder} className="snow-cap" aria-hidden style={at ? { left: at.left, top: at.top } : undefined}>
      {art && (
        <>
          <svg width="1" height="1" focusable="false">
            <defs>
              <path id={`${id}s`} d={art.shape} />
              <clipPath id={`${id}c`}>
                <use href={`#${id}s`} />
              </clipPath>
            </defs>
            {/* The shadow the snow throws on the element. */}
            <use href={`#${id}s`} transform="translate(0 3)" fill="#1f3350" opacity=".5" filter="url(#snowcap-shadow)" />
            {/* A faint outline, so the snow does not vanish on a white page. */}
            <use href={`#${id}s`} fill="none" stroke="#8ea2bf" strokeOpacity=".45" strokeWidth="1.1" />
            <use href={`#${id}s`} fill="url(#snowcap-fill)" filter="url(#snowcap-soft)" />
            <g clipPath={`url(#${id}c)`} fill="none" strokeLinecap="round" strokeLinejoin="round">
              {/* Shade along the underside: one soft line, built from a few of falling width. */}
              {[10.5, 7.5, 5.5, 3.2].map((width, i) => (
                <path key={width} d={art.lower} stroke="#6f8cba" strokeWidth={width * art.k} opacity={[0.13, 0.2, 0.26, 0.3][i]} />
              ))}
              {art.shades.map((s, i) => (
                <ellipse key={i} cx={n(s.cx)} cy={n(s.cy)} rx={n(s.rx)} ry={n(s.ry)} fill="url(#snowcap-shade)" />
              ))}
              {/* Light along the top. */}
              {[8, 5, 2.6].map((width, i) => (
                <path key={width} d={art.upper} stroke="#fff" strokeWidth={width * art.k} opacity={[0.3, 0.45, 0.7][i]} />
              ))}
              <rect x={n(art.box.x)} y={n(art.box.y)} width={n(art.box.width)} height={n(art.box.height)} filter="url(#snowcap-grain)" opacity=".2" />
            </g>
          </svg>
          {art.glints.map((g, i) => (
            <svg
              key={i}
              className="snow-glint"
              width={n(g.r * 2)}
              height={n(g.r * 2)}
              focusable="false"
              style={{ left: g.x - g.r, top: g.y - g.r, animationDelay: `${g.delay.toFixed(2)}s`, animationDuration: `${g.time.toFixed(2)}s` } as CSSProperties}
            >
              <path d={star(g.r)} fill="#fff" stroke="#6f9fe0" strokeWidth=".45" strokeLinejoin="round" />
            </svg>
          ))}
        </>
      )}
    </span>
  );
}

/** The colours and filters every drift on the page shares. Rendered once, by the shop's layout. */
export function SnowCapDefs() {
  return (
    <svg className="snow-cap-defs" width="0" height="0" aria-hidden focusable="false">
      <defs>
        <linearGradient id="snowcap-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" />
          <stop offset=".42" stopColor="#fbfdff" />
          <stop offset=".76" stopColor="#e3ecf8" />
          <stop offset="1" stopColor="#b4c6e0" />
        </linearGradient>
        <radialGradient id="snowcap-shade">
          <stop offset="0" stopColor="#8fa9d0" stopOpacity=".5" />
          <stop offset=".55" stopColor="#8fa9d0" stopOpacity=".22" />
          <stop offset="1" stopColor="#8fa9d0" stopOpacity="0" />
        </radialGradient>
        <filter id="snowcap-soft" x="-5%" y="-30%" width="110%" height="160%">
          <feGaussianBlur stdDeviation=".4" />
        </filter>
        <filter id="snowcap-shadow" x="-12%" y="-120%" width="124%" height="340%">
          <feGaussianBlur stdDeviation="2.4" />
        </filter>
        {/* Fine grain, so the snow does not look like plastic. */}
        <filter id="snowcap-grain" x="0" y="0" width="1" height="1">
          <feTurbulence type="fractalNoise" baseFrequency="1.15" numOctaves="2" seed="7" />
          <feColorMatrix values="0 0 0 0 .38  0 0 0 0 .48  0 0 0 0 .66  2.4 0 0 0 -.8" />
        </filter>
      </defs>
    </svg>
  );
}
