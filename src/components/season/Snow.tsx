"use client";

import { Snowflake } from "lucide-react";
import { usePathname } from "next/navigation";
import { useSyncExternalStore, type CSSProperties } from "react";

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

/** The same "random" numbers on the server and in the browser, so the flakes never jump on load. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const rand = seeded(20261224);
const between = (min: number, max: number) => min + rand() * (max - min);

/**
 * Three depths, as through a camera: small soft specks far away, crisp ice crystals in the middle, and a
 * few large ones close to the lens, slightly out of focus and falling fastest. `[how many, how many of
 * them a phone shows, size in px, seconds to fall]`.
 */
const DEPTHS = {
  far: [12, 6, [3.5, 6], [17, 26]],
  mid: [13, 6, [13, 22], [12, 19]],
  near: [5, 2, [28, 40], [8, 12]],
} as const;

type Flake = { depth: keyof typeof DEPTHS; phone: boolean; crystal: number; style: CSSProperties };

const FLAKES: Flake[] = (Object.keys(DEPTHS) as (keyof typeof DEPTHS)[]).flatMap((depth) => {
  const [count, onPhone, size, fall] = DEPTHS[depth];
  return Array.from({ length: count }, (_, i) => {
    const seconds = between(fall[0], fall[1]);
    return {
      depth,
      // The ones a phone shows are the first of each depth, so they too are spread over the whole width.
      phone: i < onPhone,
      crystal: 1 + ((i + (depth === "near" ? 1 : 0)) % 3),
      style: {
        // Each depth is dealt its own columns across the screen, then nudged, so no two flakes share a lane.
        "--x": `${((((i * 7) % count) + between(0.1, 0.9)) / count) * 100}%`,
        "--s": `${between(size[0], size[1]).toFixed(1)}px`,
        "--o": between(depth === "near" ? 0.5 : 0.7, depth === "near" ? 0.75 : 1).toFixed(2),
        "--t": `${seconds.toFixed(1)}s`,
        // Negative: every flake is already somewhere on its way down when the page opens.
        "--d": `${(-rand() * seconds).toFixed(1)}s`,
        "--w": `${between(12, 44).toFixed(0)}px`,
        // A crystal turns slowly as it falls, some one way and some the other.
        "--r": `${between(9, 22).toFixed(1)}s`,
        "--dir": rand() < 0.5 ? "normal" : "reverse",
      } as CSSProperties,
    };
  });
});

/** Snow over the shop's pages. It takes no clicks and is hidden from screen readers. */
export function Snow() {
  const pathname = usePathname();
  const off = useSnowOff();
  if (off !== false || QUIET.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null;
  return (
    <div className="xmas-snow" aria-hidden>
      {FLAKES.map(({ depth, phone, crystal, style }, i) => (
        <i key={i} className={`${depth}${phone ? " phone" : ""}`} style={style}>
          <b style={depth === "far" ? undefined : { backgroundImage: `url(/xmas-flake-${crystal}.svg)` }} />
        </i>
      ))}
    </div>
  );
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
