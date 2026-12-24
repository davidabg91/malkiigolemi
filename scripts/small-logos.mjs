// The logo and the icons in the sizes the pages need. The originals of the two logos are in scripts/logo: 2072 and
// 2578 wide, on nothing, with clean edges. logo.png is for share pictures, e-mails and the offline page.
// Run by hand after the logo changes: node scripts/small-logos.mjs
import { writeFileSync } from "node:fs";
import sharp from "sharp";

const webp = { quality: 82, alphaQuality: 90, effort: 6 };
// The words on the red and orange labels blur when the colours are kept at half size, hence smartSubsample.
const sharpWebp = { quality: 90, alphaQuality: 100, smartSubsample: true, effort: 6 };
for (const name of ["logo", "logo-xmas"]) {
  // 1080 is three quarters of the screen of the finest phones, 640 is for everything else.
  await sharp(`scripts/logo/${name}.webp`).resize({ width: 1080 }).webp(sharpWebp).toFile(`public/${name}.webp`);
  await sharp(`scripts/logo/${name}.webp`).resize({ width: 640 }).webp(sharpWebp).toFile(`public/${name}-640.webp`);
}
await sharp("scripts/logo/logo.webp").resize(1036, 291, { fit: "fill" }).png({ palette: true, quality: 95, effort: 10 }).toFile("public/logo.png");
await sharp("public/logo-emblem.png").resize({ width: 256 }).webp(webp).toFile("public/logo-emblem-256.webp");
await sharp("public/xmas-cone.webp").resize({ width: 400 }).webp(webp).toFile("public/xmas-cone-400.webp");
for (const size of [48, 96]) await sharp("public/favicon.png").resize(size, size).png({ palette: true, quality: 90 }).toFile(`public/favicon-${size}.png`);

// favicon.ico, for whoever asks for that name: a list of the PNGs in it, then the PNGs themselves.
const icons = await Promise.all([32, 48].map(async (size) => ({ size, png: await sharp("public/favicon.png").resize(size, size).png().toBuffer() })));
const head = Buffer.alloc(6 + 16 * icons.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(icons.length, 4);
let at = head.length;
icons.forEach(({ size, png }, i) => {
  const row = 6 + 16 * i;
  head.writeUInt8(size, row);
  head.writeUInt8(size, row + 1);
  head.writeUInt16LE(1, row + 4);
  head.writeUInt16LE(32, row + 6);
  head.writeUInt32LE(png.length, row + 8);
  head.writeUInt32LE(at, row + 12);
  at += png.length;
});
writeFileSync("src/app/favicon.ico", Buffer.concat([head, ...icons.map((i) => i.png)]));
