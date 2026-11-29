import type { ReactNode } from "react";

/** The bulbs' colours, in the order they follow each other along the wire. */
const BULBS = ["#ff5d4f", "#ffc640", "#3fd07f", "#58a8ff"];
/** Pixels from one bulb to the next. */
const GAP = 24;

/**
 * A string of lights running all the way round a panel, hugging its rounded edge. One rounded rectangle
 * per colour, drawn as a dotted line whose every dot is a bulb; the colours light up one after another,
 * so the glow travels round the panel. Shown only while the lights are switched on (see christmas.css).
 */
export function LightsFrame({ radius = 28 }: { radius?: number }) {
  const rx = radius + 4;
  const period = GAP * BULBS.length;
  return (
    <svg className="xmas-frame" aria-hidden>
      <rect className="wire" width="100%" height="100%" rx={rx} />
      {BULBS.map((colour, i) => (
        <rect
          key={colour}
          className="bulbs"
          width="100%"
          height="100%"
          rx={rx}
          strokeDasharray={`0.01 ${period - 0.01}`}
          strokeDashoffset={-i * GAP}
          style={{ color: colour, animationDelay: `${(-i * 0.7).toFixed(1)}s` }}
        />
      ))}
      {/* The bright filament in the middle of every bulb. */}
      <rect className="cores" width="100%" height="100%" rx={rx} strokeDasharray={`0.01 ${GAP - 0.01}`} />
    </svg>
  );
}

/**
 * Wraps a panel so the Christmas decoration can sit on its edges: snow lying along the top (a panel that
 * clips its own content cannot carry anything that sticks out of it) and, with `lights`, a string of
 * lights round it. Without the decoration the wrapper changes nothing.
 * `wide` is for panels as wide as the page; `radius` is the panel's corner radius in pixels.
 */
export function Snowy({
  children,
  wide = false,
  lights = false,
  radius = 28,
  className = "",
}: {
  children: ReactNode;
  wide?: boolean;
  lights?: boolean;
  radius?: number;
  className?: string;
}) {
  return (
    <div className={`snowy ${wide ? "snowy-wide" : ""} ${className}`}>
      {children}
      {lights && <LightsFrame radius={radius} />}
    </div>
  );
}
