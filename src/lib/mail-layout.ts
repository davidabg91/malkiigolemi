import type { CourierId } from "./couriers";
import { type OrderStage, STAGE_LOOK, stepLabels, stepStages } from "./order-look";
import { COMPANY, site } from "./site";

/**
 * How the shop's e-mails look: the site's warm beige page, a head in the colour and with the picture of the order's
 * stage (as on the order's own page, see lib/order-look.ts) with the button in it, and a white card under it.
 * Mail programs understand little CSS (Outlook draws with Word), so everything is tables with styles written
 * on the elements; the <style> block only makes the side spaces smaller on phones.
 */

export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export const MAIL_COLORS = { page: "#f1e4dc", panel: "#faf4f0", line: "#eadfd7", ink: "#160f0d", soft: "#655851", dark: "#2e2320", light: "#f8ece4", gold: "#c0884f", link: "#8a5524" };
const C = MAIL_COLORS;
export const MAIL_FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const FONT = MAIL_FONT;
export const MAIL_TABLE = `role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"`;

const TABLE = MAIL_TABLE;

/** The round white icons drawn by scripts/mail-icons.mjs. */
export type MailIcon = "check" | "card" | "box" | "truck" | "store" | "home" | "cancel" | "undo" | "bell" | "clock" | "phone" | "note";

export type MailOptions = {
  /** Gives the head its colour and its picture. */
  stage?: OrderStage;
  /** A round icon instead of the picture, for a letter that is not about an order's way. */
  icon?: MailIcon;
  /** Over the title: the order's number, for example. */
  under?: string;
  /** Under the title: what the letter says, in a sentence or two; ready HTML. */
  lead?: string;
  /** What the inbox shows after the subject. */
  preheader?: string;
  cta?: { href: string; label: string };
  /** Small print under the card; ready HTML. */
  footer?: string;
};

/** A link in the running text. */
export const mailLink = (href: string, text: string) => `<a href="${escapeHtml(href)}" style="color:${C.link};font-weight:600;text-decoration:underline">${escapeHtml(text)}</a>`;

/** A paragraph; `html` is ready HTML. */
export const mailText = (html: string) => `<p style="margin:0 0 14px;${FONT};font-size:16px;line-height:1.6;color:${C.ink}">${html}</p>`;

/** The title of a part of the letter. */
export const mailHeading = (text: string) => `<h2 style="margin:26px 0 0;${FONT};font-size:18px;line-height:1.3;font-weight:700;color:${C.ink}">${escapeHtml(text)}</h2>`;

/**
 * A beige box with a small label over each piece of text: delivery, payment, note. Texts are ready HTML, empty ones are
 * left out; a round icon can stand before each. `first` is for a box the letter opens with.
 */
export function mailFacts(facts: [label: string, html: string | null | undefined | false, icon?: MailIcon][], first = false) {
  const rows = facts.filter((f): f is [string, string, MailIcon?] => Boolean(f[1]));
  if (!rows.length) return "";
  return `<table ${TABLE} style="margin:${first ? 0 : 20}px 0 0"><tr><td bgcolor="${C.panel}" style="background:${C.panel};border-radius:18px;padding:6px 18px">
<table ${TABLE}>${rows
    .map(([label, html, icon], i) => {
      const edge = i ? `border-top:1px solid ${C.line};` : "";
      return `<tr>${icon ? `<td width="52" valign="top" style="width:52px;padding:14px 0;${edge}"><img src="${escapeHtml(site.url)}/mail/${icon}.png" width="40" height="40" alt="" style="display:block;border:0;width:40px;height:40px"></td>` : ""}<td${icon ? "" : ` colspan="2"`} valign="middle" style="padding:12px 0;${edge}${FONT};font-size:15px;line-height:1.5;color:${C.ink}"><span style="display:block;font-size:13px;color:${C.soft}">${escapeHtml(label)}</span>${html}</td></tr>`;
    })
    .join("")}</table>
</td></tr></table>`;
}

/** The order's way, as on its page: a round sign for each step in its own colour, grey while still to come. `current` counts from 0. */
export function mailSteps(pickup: boolean, current: number) {
  const names = ["placed", "confirmed", pickup ? "ready" : "shipped", pickup ? "taken" : "delivered"];
  const colors = stepStages(pickup).map((s) => STAGE_LOOK[s].accent);
  const bar = (color: string | null) => `<td valign="middle"><table ${TABLE}><tr><td height="4" ${color ? `bgcolor="${color}" ` : ""}style="height:4px;line-height:4px;font-size:0;${color ? `background:${color}` : ""}">&nbsp;</td></tr></table></td>`;
  return `<table ${TABLE} style="margin:0 0 8px"><tr>${stepLabels(pickup)
    .map((label, i) => {
      const done = i <= current;
      const icon = `<td width="44" style="width:44px"><img src="${escapeHtml(site.url)}/mail/step-${names[i]}${done ? "" : "-off"}.png" width="44" height="44" alt="" style="display:block;border:0;width:44px;height:44px"></td>`;
      return `<td width="25%" valign="top" align="center"><table ${TABLE}><tr>${bar(i ? (done ? colors[i] : C.line) : null)}${icon}${bar(i < 3 ? (i < current ? colors[i] : C.line) : null)}</tr></table><span class="step" style="display:block;padding:8px 2px 0;${FONT};font-size:13px;line-height:1.25;color:${done ? C.ink : C.soft};${i === current ? "font-weight:700" : ""}">${escapeHtml(label)}</span></td>`;
    })
    .join("")}</tr></table>`;
}

/** How large each courier's logo (public/mail/courier-*.png) is shown: of very different shapes, these look equally big. */
const COURIER_SIZE: Record<CourierId, [width: number, height: number]> = { econt: [96, 20], speedy: [96, 30], boxnow: [49, 36], pigeon: [92, 31] };

/** The parcel: who carries it, its number and the courier's own tracking. */
export function mailParcel({ courier, name, number, href }: { courier: CourierId | null; name: string | null; number: string; href: string | null }) {
  const { accent } = STAGE_LOOK.shipped;
  const logo = courier
    ? `<img src="${escapeHtml(site.url)}/mail/courier-${courier}.png" width="${COURIER_SIZE[courier][0]}" height="${COURIER_SIZE[courier][1]}" alt="${escapeHtml(name ?? "")}" style="display:block;border:0;width:${COURIER_SIZE[courier][0]}px;height:${COURIER_SIZE[courier][1]}px;${FONT};font-size:16px;font-weight:700;color:${C.ink}">`
    : `<span style="${FONT};font-size:16px;font-weight:700;color:${C.ink}">${escapeHtml(name ?? "Куриер")}</span>`;
  return `<table ${TABLE} style="margin:20px 0 0"><tr><td bgcolor="#f0ebff" style="background:#f0ebff;border-radius:18px;padding:16px 18px 18px">
<table ${TABLE}><tr><td bgcolor="#ffffff" style="background:#ffffff;border-radius:14px;padding:14px 16px"><table ${TABLE}><tr><td valign="middle">${logo}</td><td valign="middle" align="right" style="${FONT};font-size:13px;line-height:1.4;color:${C.soft}">Товарителница<br><strong style="font-size:16px;color:${C.ink}">${escapeHtml(number)}</strong></td></tr></table></td></tr></table>
${href ? mailButton(href, "Проследи пратката", accent, 14) : ""}</td></tr></table>`;
}

const mailButton = (href: string, label: string, color: string, top: number) =>
  `<table ${TABLE} style="margin:${top}px 0 0"><tr><td align="center" bgcolor="${color}" style="background:${color};border-radius:999px"><a href="${escapeHtml(href)}" style="display:block;padding:15px 24px;${FONT};font-size:16px;line-height:1.3;font-weight:700;color:#ffffff;text-decoration:none">${escapeHtml(label)}</a></td></tr></table>`;

export type MailProduct = {
  name: string;
  /** Under the name: colour, quantity, delivery time. */
  details: string[];
  total: string;
  /** The small square picture (app/mail-photo); null for a line without a product or without a photo. */
  photo?: string | null;
  /** The product's page; null when it cannot be opened (hidden, deleted, a line typed in by hand). */
  href?: string | null;
  linkLabel?: string;
};

/** The products with their pictures; the picture, the name and the words under it all open the product. */
export function mailProducts(products: MailProduct[]) {
  const rows = products.map((p, i) => {
    const edge = i ? `border-top:1px solid ${C.line};` : "";
    const picture = p.photo
      ? `<img src="${escapeHtml(p.photo)}" width="72" height="72" alt="" style="display:block;width:72px;height:72px;border:0;border-radius:14px;background:${C.panel}">`
      : `<table role="presentation" width="72" cellpadding="0" cellspacing="0" border="0"><tr><td width="72" height="72" align="center" bgcolor="${C.light}" style="width:72px;height:72px;background:${C.light};border-radius:14px;${FONT};font-size:26px;font-weight:700;color:${C.gold}">${escapeHtml(p.name.trim().slice(0, 1).toLocaleUpperCase("bg"))}</td></tr></table>`;
    const open = (inner: string, style: string) => (p.href ? `<a href="${escapeHtml(p.href)}" style="${style};text-decoration:none">${inner}</a>` : inner);
    return `<tr>
<td width="72" valign="top" style="width:72px;padding:14px 0;${edge}">${open(picture, "display:block")}</td>
<td valign="top" style="padding:14px 10px 14px 14px;${edge}${FONT};font-size:15px;line-height:1.4;color:${C.ink}">${open(`<span style="color:${C.ink};font-weight:600">${escapeHtml(p.name)}</span>`, `color:${C.ink}`)}${p.details
      .map((d) => `<span style="display:block;padding-top:3px;font-size:13px;color:${C.soft}">${escapeHtml(d)}</span>`)
      .join("")}${p.href ? `<span style="display:block;padding-top:5px;font-size:13px">${open(`${escapeHtml(p.linkLabel ?? "Виж продукта")}&nbsp;›`, `color:${C.link};font-weight:600`)}</span>` : ""}</td>
<td valign="top" align="right" style="padding:14px 0;${edge}${FONT};font-size:15px;line-height:1.4;font-weight:600;white-space:nowrap;color:${C.ink}">${escapeHtml(p.total)}</td>
</tr>`;
  });
  return `<table ${TABLE} style="margin:8px 0 0">${rows.join("")}</table>`;
}

/** Delivery, discount and the sum under the products; the last row is the large one. */
export function mailTotals(rows: [label: string, sum: string][]) {
  return `<table ${TABLE} style="border-top:2px solid ${C.dark};margin:0">${rows
    .map(([label, sum], i) => {
      const last = i === rows.length - 1;
      const look = `${FONT};${last ? `font-size:19px;font-weight:700;color:${C.ink};padding:8px 0 0` : `font-size:15px;color:${C.soft};padding:${i ? 4 : 12}px 0 0`}`;
      return `<tr><td style="${look}">${escapeHtml(label)}</td><td align="right" style="${look};white-space:nowrap">${escapeHtml(sum)}</td></tr>`;
    })
    .join("")}</table>`;
}

/** Small print under the card. */
export const mailSmall = (html: string) => `<p style="margin:0 0 12px;${FONT};font-size:12px;line-height:1.6;color:${C.soft}">${html}</p>`;

/** The trader, at the foot of every letter to a customer. */
export const mailCompany = () => mailSmall(`${escapeHtml(COMPANY.name)}, ЕИК ${escapeHtml(COMPANY.eik)}<br>${escapeHtml(COMPANY.address)}`);

/**
 * The page every letter stands on: the beige background, the logo, and under it `rows` (ready <tr>s of a table 580 wide).
 * The logo brings its own light plate for dark mode (scripts/mail-logo.mjs). Letters sent before it still show
 * public/mail-logo.png, so that file stays.
 * `css` is added to the few rules for phones, `above` stands over the logo, which leads to `home`.
 */
export function mailPage(title: string, rows: string, { preheader, css = "", above = "", home = site.url }: { preheader?: string; css?: string; above?: string; home?: string } = {}) {
  const url = escapeHtml(site.url);
  return `<!doctype html>
<html lang="bg" xmlns="http://www.w3.org/1999/xhtml"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${escapeHtml(title)}</title>
<style>:root{color-scheme:light}@media (max-width:480px){.side{padding-left:18px!important;padding-right:18px!important}.page{padding-left:10px!important;padding-right:10px!important}.title{font-size:27px!important}.step{font-size:11.5px!important;letter-spacing:-.01em}${css}}</style></head>
<body style="margin:0;padding:0;background:${C.page};-webkit-text-size-adjust:100%">
${preheader ? `<div style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:${C.page}">${escapeHtml(preheader)}${"&#847;&zwnj;&nbsp;".repeat(40)}</div>` : ""}
<table ${TABLE} bgcolor="${C.page}" style="background:${C.page}"><tr><td align="center" class="page" style="padding:24px 16px 36px">
<table role="presentation" width="580" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:580px">
${above}<tr><td align="center" style="padding:0 0 12px"><a href="${escapeHtml(home)}" style="text-decoration:none"><img src="${url}/mail/logo.png" width="256" height="82" alt="${escapeHtml(site.name)}" style="display:block;border:0;width:256px;height:82px;${FONT};font-size:18px;font-weight:700;color:${C.ink}"></a></td></tr>
${rows}
</table>
</td></tr></table>
</body></html>`;
}

/** The whole letter; `body` is ready HTML. */
export function mailLayout(title: string, body: string, { stage = "placed", icon, under, lead, preheader, cta, footer = "" }: MailOptions = {}) {
  const url = escapeHtml(site.url);
  const { from, ink } = STAGE_LOOK[stage];
  return mailPage(
    title,
    `<tr><td align="center" bgcolor="${from}" class="side" style="background:${from};border-radius:28px 28px 0 0;padding:32px 44px ${icon ? 34 : 22}px">
${icon ? `<img src="${url}/mail/${icon}.png" width="64" height="64" alt="" style="display:block;border:0;width:64px;height:64px;margin:0 0 16px">` : ""}
${under ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px"><tr><td bgcolor="#ffffff" style="background:#ffffff;border-radius:999px;padding:6px 16px;${FONT};font-size:14px;line-height:1.4;font-weight:700;color:${ink}">${escapeHtml(under)}</td></tr></table>` : ""}
<h1 class="title" style="margin:0;${FONT};font-size:32px;line-height:1.15;font-weight:800;letter-spacing:-.02em;color:${ink}">${escapeHtml(title)}</h1>
${lead ? `<p style="margin:12px 0 0;${FONT};font-size:16px;line-height:1.55;color:${ink}">${lead}</p>` : ""}
${cta ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 0"><tr><td align="center" bgcolor="${C.dark}" style="background:${C.dark};border-radius:999px"><a href="${escapeHtml(cta.href)}" style="display:block;padding:15px 34px;${FONT};font-size:16px;line-height:1.3;font-weight:700;color:#ffffff;text-decoration:none">${escapeHtml(cta.label)}</a></td></tr></table>` : ""}
</td></tr>
${icon ? "" : `<tr><td bgcolor="${from}" style="background:${from};font-size:0;line-height:0"><img src="${url}/mail/scene-${stage}.png" width="580" alt="" style="display:block;border:0;width:100%;max-width:580px;height:auto"></td></tr>`}
<tr><td bgcolor="#ffffff" class="side" style="background:#ffffff;border-radius:0 0 28px 28px;padding:28px 34px 32px;${FONT};font-size:16px;line-height:1.6;color:${C.ink}">
${body}
</td></tr>
${footer ? `<tr><td align="center" class="side" style="padding:26px 30px 0">${footer}</td></tr>` : ""}`,
    { preheader },
  );
}

/** How to reach the shop, above the small print of the letters to customers; not `friendly` speaks as "Вие". */
export const mailContacts = (friendly = true) =>
  `<p style="margin:0 0 16px;${FONT};font-size:14px;line-height:1.8;color:${C.ink}"><strong>${friendly ? "Имаш въпрос?" : "Имате въпрос?"}</strong><br>${mailLink(site.phoneHref, site.phone)} &nbsp;·&nbsp; ${mailLink(`mailto:${site.email}`, site.email)}<br>${mailLink(site.facebookUrl, "Групата ни във Facebook")}</p>`;
