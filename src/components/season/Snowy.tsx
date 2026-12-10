import type { ReactNode } from "react";
import { LightsFrame } from "./LightsFrame";
import { SnowCap } from "./SnowCap";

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
      <SnowCap />
      {lights && <LightsFrame radius={radius} />}
    </div>
  );
}
