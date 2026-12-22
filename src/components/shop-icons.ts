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

/** A box with a lightning bolt: in the shop, sent at once. */
export const AtOnce = createLucideIcon("at-once", [
  ["path", { d: "M3 8.6h18v10a2.2 2.2 0 0 1-2.2 2.2H5.2A2.2 2.2 0 0 1 3 18.6z", key: "box" }],
  ["path", { d: "m3 8.6 2.3-4.2a2 2 0 0 1 1.8-1.1h9.8a2 2 0 0 1 1.8 1.1L21 8.6", key: "lid" }],
  ["path", { d: "M12 3.3v5.3", key: "fold" }],
  ["path", { d: "m12.9 10.6-4 4.7h2.7l-.6 3.4 4-4.7h-2.7z", fill: RED, stroke: RED, strokeWidth: "1", key: "bolt" }],
]);

/** A flame with a red heart: what most people look for. */
export const Hot = createLucideIcon("hot", [
  ["path", { d: "M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1.1-2.1-.2-4 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3a2.5 2.5 0 0 0 2.5 2.5z", key: "flame" }],
  ["path", { d: "M12.6 13.4c1.5 1 2.5 2.1 2.5 3.5a3.05 3.05 0 0 1-6.1 0c0-.5.1-.9.3-1.3 1.7-.1 2.9-.9 3.3-2.2z", fill: RED, stroke: RED, strokeWidth: "1", key: "heart" }],
]);

/** A delivery truck that carries "0 €". */
export const FreeTruck = createLucideIcon("free-truck", [
  ["path", { d: "M15 18V6a2 2 0 0 0-2-2H3.5a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1H4", key: "cargo" }],
  ["path", { d: "M14.5 18H8.5", key: "floor" }],
  ["path", { d: "M19 18h2.5a1 1 0 0 0 1-1v-3.6a1 1 0 0 0-.2-.6l-3-4.2a1 1 0 0 0-.8-.4H15", key: "cab" }],
  ["circle", { cx: "17", cy: "18", r: "2", key: "front" }],
  ["circle", { cx: "6.3", cy: "18", r: "2", key: "back" }],
  ["ellipse", { cx: "5.7", cy: "10", rx: "1.5", ry: "2.4", stroke: RED, strokeWidth: "1.5", key: "zero" }],
  ["path", { d: "M12.6 8.2a2.3 2.4 0 1 0 0 3.6M9 9.4h2.6M9 10.7h2.2", stroke: RED, strokeWidth: "1.3", key: "euro" }],
]);

/** A coin of five euros. */
export const UpToFive = createLucideIcon("up-to-five", [
  ["circle", { cx: "12", cy: "12", r: "9.7", key: "coin" }],
  ["path", { d: "M10.6 8.5H7.2l-.4 3.3c.5-.4 1.1-.6 1.7-.6a2.15 2.15 0 1 1-2 2.9", stroke: RED, strokeWidth: "1.8", key: "five" }],
  ["path", { d: "M18.1 9.5a3 3.1 0 1 0 0 5M12.9 11.2h3.5M12.9 12.8h3", strokeWidth: "1.5", key: "euro" }],
]);

/** The shop itself, with a red door: everything in it. */
export const Storefront = createLucideIcon("storefront", [
  ["path", { d: "M4 10.95V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8.05", key: "walls" }],
  ["path", { d: "M17.774 10.31a1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.451 0 1.12 1.12 0 0 0-1.548 0 2.5 2.5 0 0 1-3.452 0 1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.77-3.248l2.889-4.184A2 2 0 0 1 7 2h10a2 2 0 0 1 1.653.873l2.895 4.192a2.5 2.5 0 0 1-3.774 3.244", key: "awning" }],
  ["path", { d: "M14.7 21v-4.6a1 1 0 0 0-1-1h-3.4a1 1 0 0 0-1 1V21z", fill: RED, stroke: RED, key: "door" }],
]);
