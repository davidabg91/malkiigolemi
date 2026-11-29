"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";

/** The bulbs in the order they follow each other along the wire: the picture's name and the colour of its light. */
const COLOURS = [
  ["red", "#ff5a45"],
  ["yellow", "#ffd246"],
  ["green", "#45e07a"],
  ["blue", "#4fa3ff"],
  ["orange", "#ff9638"],
] as const;

/** Pixels of wire from one bulb to the next. */
const GAP = 46;
/** From the top of a bulb's socket to the middle of its glass, at the size it is shown. */
const REACH = 12.5;
/** How far the bulbs on the sides lean away from the panel, in degrees. */
const SIDE = 13;
/** The frame's own box is wider and deeper than the wire, so the light has room (see christmas.css). */
const PAD_X = 11;
const PAD_BOTTOM = 33;

type Bulb = { key: number; name: string; group: number; bulb: CSSProperties; glow: CSSProperties };

/**
 * Where the bulbs hang on a wire that runs down the right side of a `w × h` box with corners of radius
 * `r`, along the bottom and up the left side. The top is left out: snow lies there. The bulbs are spread
 * evenly over the whole length, so there is never a gap or a crowded corner whatever the box's size.
 */
function hang(w: number, h: number, r: number): Bulb[] {
  const side = Math.max(0, h - 2 * r);
  const bottom = Math.max(0, w - 2 * r);
  const arc = (Math.PI * r) / 2;
  const total = side * 2 + bottom + arc * 2;
  const count = Math.round(total / GAP);
  if (count < 3) return [];
  const step = total / count;

  return Array.from({ length: count }, (_, i) => {
    let s = (i + 0.5) * step;
    let x: number;
    let y: number;
    let lean: number;
    if (s < side) {
      x = w;
      y = r + s;
      lean = -SIDE;
    } else if ((s -= side) < arc) {
      x = w - r + r * Math.cos(s / r);
      y = h - r + r * Math.sin(s / r);
      lean = -SIDE * (1 - s / arc);
    } else if ((s -= arc) < bottom) {
      x = w - r - s;
      y = h;
      lean = 0;
    } else if ((s -= bottom) < arc) {
      x = r - r * Math.sin(s / r);
      y = h - r + r * Math.cos(s / r);
      lean = SIDE * (s / arc);
    } else {
      x = 0;
      y = h - r - (s - arc);
      lean = SIDE;
    }
    // No two bulbs hang quite alike: each swings a few degrees off, always the same way for the same bulb.
    const turn = lean + (((i * 37) % 11) - 5) * (lean === 0 ? 2.2 : 1.1);
    const rad = (turn * Math.PI) / 180;
    const [name, light] = COLOURS[i % COLOURS.length];
    return {
      key: i,
      name,
      group: i % 3,
      bulb: { left: PAD_X + x, top: y, transform: `rotate(${turn.toFixed(1)}deg)`, backgroundImage: `url(/xmas-bulb-${name}.svg)` },
      glow: { left: PAD_X + x - Math.sin(rad) * REACH, top: y + Math.cos(rad) * REACH, color: light },
    };
  });
}

/**
 * A string of lights round a panel: a wire along its edge and glass bulbs hanging from it down both
 * sides and along the bottom. Every bulb glows steadily; three groups of them brighten and settle in
 * turn, each at its own pace. Drawn only while the lights are switched on (Админ → Коледа): the frame
 * has no size otherwise, and so no bulbs. `radius` is the panel's corner radius in pixels.
 */
export function LightsFrame({ radius = 28 }: { radius?: number }) {
  const frame = useRef<HTMLSpanElement>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const watch = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width - PAD_X * 2);
      const h = Math.round(entry.contentRect.height - PAD_BOTTOM);
      setBox((old) => (old && old.w === w && old.h === h ? old : w > 0 && h > 0 ? { w, h } : null));
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const r = radius + 3;
  const bulbs = useMemo(() => (box ? hang(box.w, box.h, r) : []), [box, r]);

  return (
    <span ref={frame} className="xmas-frame" aria-hidden>
      <span className="wire" style={{ borderRadius: r }} />
      <span className="glow glow-steady">
        {bulbs.map((b) => (
          <b key={b.key} style={b.glow} />
        ))}
      </span>
      {[0, 1, 2].map((group) => (
        <span key={group} className={`glow glow-flare glow-${group}`}>
          {bulbs
            .filter((b) => b.group === group)
            .map((b) => (
              <b key={b.key} style={b.glow} />
            ))}
        </span>
      ))}
      {bulbs.map((b) => (
        <i key={b.key} style={b.bulb} />
      ))}
    </span>
  );
}
