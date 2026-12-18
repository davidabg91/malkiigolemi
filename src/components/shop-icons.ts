import { createLucideIcon } from "lucide-react";

/** The shop's own icons, drawn on lucide's 24 × 24 grid so they sit next to its icons as one set. */

const RED = "#d8201a";

/** A hanging price tag with a torn edge and a percent sign: the promotions button. */
export const SaleTag = createLucideIcon("sale-tag", [
  ["path", { d: "M20.4 4.6 13.9 3.9a2 2 0 0 0-1.5.5L3.6 12a1.6 1.6 0 0 0-.4 1.9c.5 1 .4 1.6 1.3 2 .9.3.7 1.3 1.5 1.7.8.4.8 1.3 1.7 1.6.8.3 1.1 1.1 2 1.3.9.2 1.6-.1 2.2-.7l8.3-8.6a2 2 0 0 0 .5-1.4z", key: "tag" }],
  ["circle", { cx: "17.1", cy: "7.5", r: "1.2", key: "hole" }],
  ["path", { d: "M18 6.6 22 2.6", key: "string" }],
  ["circle", { cx: "8.9", cy: "11.7", r: "1.2", key: "p1" }],
  ["circle", { cx: "12.7", cy: "15.5", r: "1.2", key: "p2" }],
  ["path", { d: "m13.6 10.9-5.4 5.4", key: "slash" }],
]);

/** A jar of cream and a red lipstick. */
export const Cosmetics = createLucideIcon("cosmetics", [
  ["rect", { x: "2.5", y: "12.2", width: "8.5", height: "9.3", rx: "1.8", key: "jar" }],
  ["rect", { x: "3.1", y: "9.3", width: "7.3", height: "2.9", rx: ".9", key: "lid" }],
  ["path", { d: "M5.3 16.4q1.5-1 3 0", stroke: RED, key: "label" }],
  ["rect", { x: "14", y: "14.5", width: "7.5", height: "7", rx: ".9", key: "base" }],
  ["path", { d: "M15 14.5v-3.7h5.5v3.7", key: "neck" }],
  ["path", { d: "M15.7 10.8V5.9c0-1.7 1.9-2.4 3.3-3.8.5-.4.9-.2.9.4v8.3z", fill: RED, key: "stick" }],
]);

/** A perfume bottle with a round stopper. */
export const Perfume = createLucideIcon("perfume", [
  ["rect", { x: "8.7", y: "2.5", width: "6.6", height: "4", rx: "1.3", key: "stopper" }],
  ["path", { d: "M10.2 6.5v2.7M13.8 6.5v2.7", key: "neck" }],
  ["path", { d: "M8.3 9.2h7.4a4 4 0 0 1 4 4v5.3a3 3 0 0 1-3 3H7.3a3 3 0 0 1-3-3v-5.3a4 4 0 0 1 4-4z", key: "bottle" }],
  ["path", { d: "M4.3 14.8h15.4", key: "level" }],
]);
