// Draws the round icons of the e-mails (public/mail/*.png) from lucide's own drawings: mail programs show no SVG.
// Run again after adding one here: node scripts/mail-icons.mjs
import { mkdir } from "node:fs/promises";
import sharp from "sharp";

const ICONS = {
  check: "check",
  card: "credit-card",
  box: "package",
  truck: "truck",
  store: "store",
  home: "package-check",
  cancel: "x",
  undo: "undo-2",
  bell: "bell",
  clock: "clock",
  phone: "phone",
  note: "message-square-text",
};

await mkdir("public/mail", { recursive: true });
for (const [name, icon] of Object.entries(ICONS)) {
  const { __iconData } = await import(`../node_modules/lucide-react/dist/esm/icons/${icon}.mjs`);
  const shapes = __iconData.node
    .map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).filter(([k]) => k !== "key").map(([k, v]) => `${k}="${v}"`).join(" ")}/>`)
    .join("");
  // Twice the size it is shown at (64 px), for sharp screens.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 64 64">
<circle cx="32" cy="32" r="32" fill="#ffffff"/>
<g transform="translate(17 17) scale(1.25)" fill="none" stroke="#160f0d" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${shapes}</g></svg>`;
  await sharp(Buffer.from(svg)).png({ palette: true }).toFile(`public/mail/${name}.png`);
}
