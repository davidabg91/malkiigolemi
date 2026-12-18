import { COMPANY, site } from "./site";

/**
 * How the shop's e-mails look: the site's warm beige page, a dark brown head with a round icon, a white card.
 * Mail programs understand little CSS (Outlook draws with Word), so everything is tables with styles written
 * on the elements; the <style> block only makes the side spaces smaller on phones.
 */

export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const C = { page: "#f1e4dc", panel: "#faf4f0", line: "#eadfd7", ink: "#160f0d", soft: "#655851", dark: "#2e2320", light: "#f8ece4", gold: "#c0884f", link: "#8a5524" };
const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const TABLE = `role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"`;

/** The icons drawn by scripts/mail-icons.mjs. */
export type MailIcon = "check" | "card" | "box" | "truck" | "store" | "home" | "cancel" | "undo" | "bell";

export type MailOptions = {
  icon?: MailIcon;
  /** Under the title, on the dark head: the order's number, for example. */
  under?: string;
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

/** A beige box with a small label over each piece of text: delivery, payment, note. Texts are ready HTML, empty ones are left out. `first` is for a box the letter opens with. */
export function mailFacts(facts: [label: string, html: string | null | undefined | false][], first = false) {
  const rows = facts.filter((f): f is [string, string] => Boolean(f[1]));
  if (!rows.length) return "";
  return `<table ${TABLE} style="margin:${first ? 0 : 20}px 0 0"><tr><td bgcolor="${C.panel}" style="background:${C.panel};border-radius:16px;padding:6px 18px">
<table ${TABLE}>${rows
    .map(
      ([label, html], i) =>
        `<tr><td style="padding:12px 0;${i ? `border-top:1px solid ${C.line};` : ""}${FONT};font-size:15px;line-height:1.5;color:${C.ink}"><span style="display:block;font-size:13px;color:${C.soft}">${escapeHtml(label)}</span>${html}</td></tr>`,
    )
    .join("")}</table>
</td></tr></table>`;
}

/** The order's way, as on its page: one bar for each step, dark up to where it is now. `current` counts from 0. */
export function mailSteps(labels: string[], current: number) {
  const width = Math.floor(100 / labels.length);
  return `<table ${TABLE} style="margin:0 0 24px"><tr>${labels
    .map((label, i) => {
      const done = i <= current;
      return `<td width="${width}%" valign="top" style="padding:0 3px"><table ${TABLE}><tr><td height="6" bgcolor="${done ? C.dark : C.line}" style="height:6px;line-height:6px;font-size:0;background:${done ? C.dark : C.line};border-radius:6px">&nbsp;</td></tr></table><span class="step" style="display:block;padding-top:7px;${FONT};font-size:12px;line-height:1.3;color:${done ? C.ink : C.soft};${done ? "font-weight:700" : ""}">${escapeHtml(label)}</span></td>`;
    })
    .join("")}</tr></table>`;
}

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

/** The whole letter; `body` is ready HTML. */
export function mailLayout(title: string, body: string, { icon = "bell", under, preheader, cta, footer = "" }: MailOptions = {}) {
  const url = escapeHtml(site.url);
  return `<!doctype html>
<html lang="bg" xmlns="http://www.w3.org/1999/xhtml"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${escapeHtml(title)}</title>
<style>:root{color-scheme:light}@media (max-width:480px){.side{padding-left:20px!important;padding-right:20px!important}.page{padding-left:10px!important;padding-right:10px!important}.title{font-size:24px!important}.step{font-size:11px!important;letter-spacing:-.01em}}</style></head>
<body style="margin:0;padding:0;background:${C.page};-webkit-text-size-adjust:100%">
${preheader ? `<div style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:${C.page}">${escapeHtml(preheader)}${"&#847;&zwnj;&nbsp;".repeat(40)}</div>` : ""}
<table ${TABLE} bgcolor="${C.page}" style="background:${C.page}"><tr><td align="center" class="page" style="padding:28px 16px 36px">
<table role="presentation" width="580" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:580px">
<tr><td align="center" style="padding:0 0 22px"><a href="${url}" style="text-decoration:none"><img src="${url}/mail-logo.png" width="220" height="62" alt="${escapeHtml(site.name)}" style="display:block;border:0;width:220px;height:62px;${FONT};font-size:18px;font-weight:700;color:${C.ink}"></a></td></tr>
<tr><td align="center" bgcolor="${C.dark}" class="side" style="background:${C.dark};border-radius:26px 26px 0 0;border-bottom:3px solid ${C.gold};padding:34px 36px 30px">
<img src="${url}/mail/${icon}.png" width="64" height="64" alt="" style="display:block;border:0;width:64px;height:64px">
<h1 class="title" style="margin:18px 0 0;${FONT};font-size:28px;line-height:1.2;font-weight:700;color:#ffffff">${escapeHtml(title)}</h1>
${under ? `<p style="margin:10px 0 0;${FONT};font-size:15px;line-height:1.5;color:#dccfc7">${escapeHtml(under)}</p>` : ""}
</td></tr>
<tr><td bgcolor="#ffffff" class="side" style="background:#ffffff;border-radius:0 0 26px 26px;padding:28px 36px 32px;${FONT};font-size:16px;line-height:1.6;color:${C.ink}">
${body}
${cta ? `<table ${TABLE} style="margin:26px 0 0"><tr><td align="center" bgcolor="${C.dark}" style="background:${C.dark};border-radius:999px"><a href="${escapeHtml(cta.href)}" style="display:block;padding:15px 24px;${FONT};font-size:16px;line-height:1.3;font-weight:700;color:#ffffff;text-decoration:none">${escapeHtml(cta.label)}</a></td></tr></table>` : ""}
</td></tr>
${footer ? `<tr><td align="center" class="side" style="padding:26px 30px 0">${footer}</td></tr>` : ""}
</table>
</td></tr></table>
</body></html>`;
}

/** How to reach the shop, above the small print of the letters to customers; not `friendly` speaks as "Вие". */
export const mailContacts = (friendly = true) =>
  `<p style="margin:0 0 16px;${FONT};font-size:14px;line-height:1.8;color:${C.ink}"><strong>${friendly ? "Имаш въпрос?" : "Имате въпрос?"}</strong><br>${mailLink(site.phoneHref, site.phone)} &nbsp;·&nbsp; ${mailLink(`mailto:${site.email}`, site.email)}<br>${mailLink(site.facebookUrl, "Групата ни във Facebook")}</p>`;
