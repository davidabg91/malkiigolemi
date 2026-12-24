// Draws the logo for the e-mails, public/mail/logo.png. Gmail turns the page of a letter dark on a phone in dark mode but
// leaves the pictures alone, and the logo's dark letters vanished there. So it stands on its own plate in the colour of
// the page (MAIL_COLORS.page): on the light page the plate is not seen, on a dark one it is a light card.
// Run again after the logo changes: node scripts/mail-logo.mjs
import sharp from "sharp";

const PAGE = "#f1e4dc";
// Twice the size it is shown at (src/lib/mail-layout.ts).
const [W, H] = [512, 164];
const LOGO = 440;

const logo = await sharp("public/logo.png").resize({ width: LOGO }).png().toBuffer();
const plate = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" rx="48" fill="${PAGE}"/></svg>`);
const out = await sharp(plate).composite([{ input: logo, gravity: "centre" }]).png({ palette: true, quality: 95, effort: 10 }).toFile("public/mail/logo.png");
console.log(`public/mail/logo.png ${out.width}x${out.height}, ${Math.round(out.size / 1024)} KB, shown at ${out.width / 2}x${out.height / 2}`);
