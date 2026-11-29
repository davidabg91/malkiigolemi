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
// The first twelve are the ones a phone shows (see christmas.css), so they are spread over the whole width.
const FLAKES = Array.from({ length: 26 }, (_, i) => {
  const size = 5 + rand() * 7;
  const fall = 11 + rand() * 12;
  return {
    "--x": `${(((i % 13) + 0.15 + rand() * 0.7) / 13) * 100}%`,
    "--s": `${size.toFixed(1)}px`,
    "--o": (0.55 + rand() * 0.4).toFixed(2),
    "--t": `${fall.toFixed(1)}s`,
    // Negative: every flake is already somewhere on its way down when the page opens.
    "--d": `${(-rand() * fall).toFixed(1)}s`,
    "--w": `${(10 + rand() * 26).toFixed(0)}px`,
  } as CSSProperties;
});

/** Light snow over the shop's pages. It takes no clicks and is hidden from screen readers. */
export function Snow() {
  const pathname = usePathname();
  const off = useSnowOff();
  if (off !== false || QUIET.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null;
  return (
    <div className="xmas-snow" aria-hidden>
      {FLAKES.map((style, i) => (
        <i key={i} style={style} />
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
