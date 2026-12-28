import "server-only";
import { dayMonth, formatPrice } from "./format";
import type { LetterChoice, LetterProduct } from "./letter-products";
import { escapeHtml, mailCompany, mailContacts, MAIL_COLORS as C, MAIL_FONT as FONT, mailLink, mailPage, mailSmall, MAIL_TABLE as TABLE } from "./mail-layout";
import { mailPhoto } from "./order-mail";
import { FREE_SHIPPING_FROM, site, WITHDRAWAL_DAYS } from "./site";

/**
 * How the weekly letter looks and what it says (lib/letters.ts sends it). The best discount stands alone at the top, the
 * others and the new products under it two by two. Like the order e-mails: only tables and inline styles, readable with
 * the pictures switched off, on a phone, and in the old Outlook. Gmail cuts a letter over 102 KB, this one is about half.
 *
 * Each link carries the reader's own token, through which app/pismo counts the opening and passes them on to the shop.
 */

/** The link of the letters the admin looks at or sends to themself: it opens everything and records nothing. */
export const TRIAL_TOKEN = "proba";
/** Stands for the token until the letter is made out to one reader; nothing a product's name could contain. */
const MARK = "~~pismo~~";

/** Where a link of the letter leads: a product, or one of these pages. */
export const LETTER_PAGES = { nachalo: "/", promo: "/promo", novi: "/novi", tarseni: "/nai-tarseni" } as const;
type Target = number | keyof typeof LETTER_PAGES;
const link = (to: Target) => `${site.url}/pismo/${MARK}/${to}`;
/** The page where the reader unsubscribes, and the address their mail program calls by itself (RFC 8058). */
const leavePage = `${site.url}/otpisvane/${MARK}`;
const leaveCall = `${site.url}/api/pismo/otpisvane/${MARK}`;

const RED = "#d8201a";
const CREAM = "#efe1d6";

export type LetterContent = {
  subject: string;
  preheader: string;
  /** The letter made out to one reader. */
  forToken: (token: string) => { subject: string; html: string; text: string; headers: Record<string, string> };
};

const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
const promos = (n: number) => many(n, "промоция", "промоции");
const news = (n: number) => many(n, "нов продукт", "нови продукта");

/** Cut at a word, so that all names in a row take the same few lines; never after an "и" or a "за" that promises more. */
function short(s: string, length: number) {
  if (s.length <= length) return s;
  const cut = s.slice(0, length + 1);
  const words = cut.slice(0, Math.max(cut.lastIndexOf(" "), Math.round(length * 0.6)));
  return `${words.replace(/([\s,.;:–—(-]+|\s(и|или|с|със|за|от|на|в|във|до|без|по))+$/i, "")}…`;
}
const nameOf = (p: LetterProduct) => (p.unit && !p.name.toLowerCase().includes(p.unit.toLowerCase()) ? `${p.name} ${p.unit}` : p.name);
const priceOf = (p: LetterProduct) => `${p.from ? "от " : ""}${formatPrice(p.price)}`;
/** One that ends at midnight ends on the day before it. */
const until = (p: LetterProduct) => (p.until ? `Промоция до ${dayMonth(new Date(p.until.getTime() - 1000))}` : null);

/** The subject and the line that inboxes show after it. They change from week to week and say only what is inside. */
function headline(choice: LetterChoice, day: string) {
  const { promo, fresh } = choice;
  const best = Math.max(0, ...promo.map((p) => p.percent));
  const lead = promo[0];
  const deal = lead ? `${short(nameOf(lead), 34)} за ${formatPrice(lead.price)} вместо ${formatPrice(lead.oldPrice!)}` : "";
  const and = (n: number) => (n ? ` и ${news(n)}` : "");
  if (!lead) return { subject: `${news(fresh.length)} в магазина тази седмица`, preheader: `${nameOf(fresh[0])} за ${priceOf(fresh[0])} и още нови предложения.` };
  const wide = { subject: `До −${best}% тази седмица${and(fresh.length)}`, preheader: `${deal}. Виж всички предложения.` };
  if (promo.length < 3) return { subject: deal, preheader: `В писмото: ${promos(promo.length)}${and(fresh.length)}.` };
  const week = Math.floor(Date.parse(`${day}T00:00:00Z`) / (7 * 86_400_000));
  return [wide, { subject: deal, preheader: `Още ${promos(promo.length - 1)}${and(fresh.length)} в писмото.` }, { subject: `Намалихме ${many(promo.length, "продукт", "продукта")}, до −${best}%`, preheader: `${deal}.${fresh.length ? ` Вътре са и ${news(fresh.length)}.` : ""}` }][week % 3];
}

const pill = (text: string, back: string, ink: string) =>
  `<span style="display:inline-block;background:${back};border-radius:999px;padding:4px 11px;${FONT};font-size:13px;line-height:1.3;font-weight:800;color:${ink};white-space:nowrap">${escapeHtml(text)}</span>`;
const badge = (p: LetterProduct) => (p.oldPrice ? pill(`−${p.percent}%`, RED, "#ffffff") : p.isNew ? pill("Ново", C.dark, "#ffffff") : "");

const button = (label: string, to: Target, dark: boolean) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto"><tr><td align="center" bgcolor="${dark ? C.dark : "#ffffff"}" style="background:${dark ? C.dark : "#ffffff"};border:2px solid ${C.dark};border-radius:999px"><a href="${link(to)}" style="display:block;padding:13px 30px;${FONT};font-size:16px;line-height:1.3;font-weight:700;color:${dark ? "#ffffff" : C.ink};text-decoration:none">${escapeHtml(label)}</a></td></tr></table>`;

/** The product's photo as a link; without one a parcel on the same background. */
function photo(p: LetterProduct, shape: "card" | "hero", radius: string) {
  const src = mailPhoto(p.id, p.image, shape);
  const [w, h] = shape === "hero" ? [246, 246] : [284, 284];
  return src
    ? `<a href="${link(p.id)}" style="text-decoration:none"><img src="${src}" width="${w}" height="${h}" alt="${escapeHtml(nameOf(p))}" style="display:block;border:0;width:100%;height:auto;border-radius:${radius};background:${C.panel};${FONT};font-size:14px;color:${C.soft}"></a>`
    : `<table ${TABLE}><tr><td align="center" height="${Math.round(h * 0.6)}" bgcolor="${C.panel}" style="background:${C.panel};border-radius:${radius}"><a href="${link(p.id)}"><img src="${site.url}/mail/box.png" width="64" height="64" alt="" style="display:block;border:0"></a></td></tr></table>`;
}

const prices = (p: LetterProduct, size: number) =>
  `<span style="${FONT};font-size:${size}px;line-height:1.2;font-weight:800;letter-spacing:-.01em;color:${p.oldPrice ? RED : C.ink};white-space:nowrap">${escapeHtml(priceOf(p))}</span>${
    p.oldPrice ? `&nbsp; <span style="${FONT};font-size:${Math.round(size * 0.68)}px;line-height:1.2;color:${C.soft};text-decoration:line-through;white-space:nowrap">${escapeHtml(formatPrice(p.oldPrice))}</span>` : ""
  }`;
const lines = (p: LetterProduct) => [until(p), p.note].filter((s): s is string => Boolean(s));

/** Dark under a discount, so that the way to it stands out; light under the rest. */
const cardButton = (p: LetterProduct) => {
  const [back, ink] = p.oldPrice ? [C.dark, "#ffffff"] : [C.light, C.ink];
  return `<table ${TABLE}><tr><td align="center" bgcolor="${back}" style="background:${back};border-radius:999px"><a href="${link(p.id)}" style="display:block;padding:11px 8px;${FONT};font-size:14px;line-height:1.3;font-weight:700;color:${ink};text-decoration:none">${p.oldPrice ? "Виж офертата" : "Виж продукта"}</a></td></tr></table>`;
};

/** A half-width card. Heights are kept for what the one beside it has, so that prices and buttons stand level. */
function half(p: LetterProduct, beside: LetterProduct | undefined) {
  const noteLines = Math.max(lines(p).length, beside ? lines(beside).length : 0);
  return `<td width="49%" valign="top" bgcolor="#ffffff" style="background:#ffffff;border-radius:20px">${photo(p, "card", "20px 20px 0 0")}
<table ${TABLE}><tr><td class="half" style="padding:12px 14px 14px"><table ${TABLE}>
<tr><td height="24" style="height:24px">${badge(p)}</td></tr>
<tr><td class="name" height="40" valign="top" style="height:40px;padding:8px 0 6px"><a href="${link(p.id)}" style="${FONT};font-size:15px;line-height:20px;font-weight:600;color:${C.ink};text-decoration:none">${escapeHtml(short(nameOf(p), 46))}</a></td></tr>
<tr><td style="padding:0 0 ${noteLines ? 2 : 12}px">${prices(p, 20)}</td></tr>
${noteLines ? `<tr><td height="${noteLines * 18}" valign="top" style="height:${noteLines * 18}px;padding:0 0 12px;${FONT};font-size:12px;line-height:18px;color:${C.soft}">${lines(p).map(escapeHtml).join("<br>")}</td></tr>` : ""}
<tr><td>${cardButton(p)}</td></tr></table></td></tr></table></td>`;
}

/** One product across the whole width, the photo beside the words: for the odd one in a row of two. */
const wide = (p: LetterProduct) => `<table ${TABLE} style="margin:0 0 12px"><tr><td width="50%" valign="middle" bgcolor="#ffffff" style="background:#ffffff;border-radius:20px 0 0 20px">${photo(p, "card", "20px 0 0 20px")}</td>
<td width="50%" valign="middle" bgcolor="#ffffff" class="half" style="background:#ffffff;border-radius:0 20px 20px 0;padding:14px 20px">
<div>${badge(p)}</div>
<div style="padding:8px 0 6px"><a href="${link(p.id)}" style="${FONT};font-size:17px;line-height:1.3;font-weight:700;color:${C.ink};text-decoration:none">${escapeHtml(short(nameOf(p), 60))}</a></div>
<div style="padding:0 0 ${lines(p).length ? 2 : 12}px">${prices(p, 22)}</div>
${lines(p).length ? `<div style="padding:0 0 12px;${FONT};font-size:12px;line-height:18px;color:${C.soft}">${lines(p).map(escapeHtml).join("<br>")}</div>` : ""}
${cardButton(p)}</td></tr></table>`;

function grid(list: LetterProduct[]) {
  const [first, rest] = list.length % 2 ? [list.slice(0, 1), list.slice(1)] : [[], list];
  const pairs = rest.flatMap((p, i) => (i % 2 ? [] : [[p, rest[i + 1]] as const]));
  return `${first.map(wide).join("")}${pairs.map(([a, b]) => `<table ${TABLE} style="margin:0 0 12px"><tr>${half(a, b)}<td width="2%" style="font-size:0;line-height:0">&nbsp;</td>${half(b, a)}</tr></table>`).join("\n")}`;
}

function section(title: string, sub: string, list: LetterProduct[], more: { label: string; to: Target }) {
  if (!list.length) return "";
  return `<tr><td align="center" class="side" style="padding:34px 20px 18px"><h2 style="margin:0;${FONT};font-size:25px;line-height:1.2;font-weight:800;letter-spacing:-.02em;color:${C.ink}">${escapeHtml(title)}</h2><p style="margin:6px 0 0;${FONT};font-size:15px;line-height:1.5;color:${C.soft}">${escapeHtml(sub)}</p></td></tr>
<tr><td>${grid(list)}</td></tr>
<tr><td align="center" style="padding:8px 0 0">${button(more.label, more.to, false)}</td></tr>`;
}

/**
 * The first product, on the dark top of the letter: the photo beside the price and the button on a computer, so that both
 * are seen without scrolling, and above them on a phone. The old Outlook, which knows no inline-block, gets a table.
 */
function hero(p: LetterProduct) {
  const column = (html: string) => `<div class="col" style="display:inline-block;width:100%;max-width:270px;vertical-align:middle">${html}</div>`;
  return `<table ${TABLE}><tr><td align="center" bgcolor="#ffffff" style="background:#ffffff;border-radius:22px;font-size:0"><!--[if mso]><table role="presentation" width="540" cellpadding="0" cellspacing="0" border="0"><tr><td width="270" valign="middle"><![endif]-->${column(`<div style="padding:12px">${photo(p, "hero", "14px")}</div>`)}<!--[if mso]></td><td width="270" valign="middle"><![endif]-->${column(`<div style="padding:12px 16px 22px;text-align:center">
<div>${badge(p)}</div>
<div style="padding:12px 0 8px"><a href="${link(p.id)}" style="${FONT};font-size:20px;line-height:1.3;font-weight:800;letter-spacing:-.01em;color:${C.ink};text-decoration:none">${escapeHtml(short(nameOf(p), 80))}</a></div>
<div style="font-size:16px">${prices(p, 32)}</div>
${p.oldPrice ? `<div style="padding:6px 0 0;${FONT};font-size:15px;line-height:1.5;font-weight:600;color:${C.ink}">Спестяваш ${escapeHtml(formatPrice(p.oldPrice - p.price))}</div>` : ""}
${lines(p).length ? `<div style="padding:4px 0 0;${FONT};font-size:13px;line-height:1.5;color:${C.soft}">${lines(p).map(escapeHtml).join("<br>")}</div>` : ""}
<div style="padding:16px 0 0">${button(p.oldPrice ? "Вземи на тази цена" : "Виж продукта", p.id, true)}</div>
</div>`)}<!--[if mso]></td></tr></table><![endif]--></td></tr></table>`;
}

const benefit = (icon: string, title: string, sub: string) =>
  `<td width="33%" align="center" valign="top" style="padding:0 6px"><img src="${site.url}/mail/${icon}.png" width="44" height="44" alt="" style="display:block;border:0;width:44px;height:44px;margin:0 auto 8px"><div style="${FONT};font-size:14px;line-height:1.3;font-weight:700;color:#ffffff">${escapeHtml(title)}</div><div style="padding:3px 0 0;${FONT};font-size:12px;line-height:1.4;color:${CREAM}">${escapeHtml(sub)}</div></td>`;

/** The letter with these products, for the Tuesday `day`; `subject` replaces the one it would write by itself. */
export function letterContent(choice: LetterChoice, { day, subject: byHand = "" }: { day: string; subject?: string }): LetterContent {
  const { promo, fresh, popular } = choice;
  const own = headline(choice, day);
  const subject = byHand || own.subject;
  const { preheader } = own;
  const lead = promo[0] ?? fresh[0];
  const best = Math.max(0, ...promo.map((p) => p.percent));
  const title = best ? `До −${best}% тази седмица` : "Ново тази седмица";
  const inside = [promo.length ? promos(promo.length) : "", fresh.length ? news(fresh.length) : ""].filter(Boolean).join(" и ");
  const why = `Рекламно съобщение от ${site.name} (${site.domain}). Получаваш го, защото с този имейл е направена поръчка при нас.`;
  const freeFrom = formatPrice(FREE_SHIPPING_FROM).replace(/[,.]00/, "");

  const rows = `<tr><td align="center" bgcolor="${C.dark}" style="background:${C.dark};border-radius:28px 28px 0 0;padding:0"><img src="${site.url}/mail/letter-top.png" width="580" alt="" style="display:block;border:0;width:100%;max-width:580px;height:auto;border-radius:28px 28px 0 0"></td></tr>
<tr><td align="center" bgcolor="${C.dark}" class="side" style="background:${C.dark};padding:6px 34px 24px">
<div style="${FONT};font-size:13px;line-height:1.4;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#e3b27c">Седмично писмо · ${escapeHtml(dayMonth(day))}</div>
<h1 class="title" style="margin:10px 0 0;${FONT};font-size:36px;line-height:1.12;font-weight:800;letter-spacing:-.02em;color:#ffffff">${escapeHtml(title)}</h1>
<p style="margin:10px 0 0;${FONT};font-size:16px;line-height:1.55;color:${CREAM}">Събрахме на едно място ${escapeHtml(inside)}.</p>
</td></tr>
<tr><td bgcolor="${C.dark}" class="lead" style="background:${C.dark};border-radius:0 0 28px 28px;padding:0 20px 20px">${hero(lead)}</td></tr>
${section("Още промоции", "Старата и новата цена са до всеки продукт.", promo.slice(1), { label: "Всички промоции", to: "promo" })}
${section(promo.length ? "Ново в магазина" : "Още нови продукти", "Добавени наскоро.", promo.length ? fresh : fresh.slice(1), { label: "Всички нови продукти", to: "novi" })}
${section("Най-търсени", "Каквото хората гледат най-много, на обичайните си цени.", popular, { label: "Виж още търсени", to: "tarseni" })}
<tr><td style="padding:34px 0 0"><table ${TABLE}><tr><td bgcolor="${C.dark}" style="background:${C.dark};border-radius:28px;padding:26px 12px"><table ${TABLE}><tr>
${benefit("truck", "Безплатна доставка", `над ${freeFrom} до офис или автомат, при плащане с карта в сайта`)}
${benefit("undo", `${WITHDRAWAL_DAYS} дни за връщане`, "от деня, в който получиш поръчката")}
${benefit("store", "Истински магазин", "в Плевен, можеш и да вземеш поръчката оттам")}
</tr></table></td></tr></table></td></tr>
<tr><td align="center" class="side" style="padding:28px 30px 0">${mailContacts()}
<p style="margin:0 0 16px;${FONT};font-size:14px;line-height:1.6;color:${C.ink}">Не искаш повече такива писма?<br>${mailLink(leavePage, "Отпиши се с един клик")}</p>
${mailSmall(`${escapeHtml(why)} Писмата за поръчките ти идват и след отписване. ${mailLink(`${site.url}/poveritelnost`, "Как пазим данните ти")}`)}
${mailSmall("Цените и наличностите са от момента на изпращане. Ако междувременно нещо се промени, важи цената в магазина.")}
${mailCompany()}</td></tr>`;

  const html = mailPage(subject, rows, {
    preheader,
    home: link("nachalo"),
    above: `<tr><td align="center" style="padding:0 0 14px;${FONT};font-size:12px;line-height:1.4;color:${C.soft}">Рекламно съобщение</td></tr>\n`,
    css: ".name{height:60px!important}.half{padding-left:11px!important;padding-right:11px!important}.col{max-width:100%!important}.lead{padding-left:10px!important;padding-right:10px!important;padding-bottom:10px!important}",
  });

  const item = (p: LetterProduct) =>
    [`- ${nameOf(p)}: ${priceOf(p)}${p.oldPrice ? ` вместо ${formatPrice(p.oldPrice)} (−${p.percent}%)` : ""}`, ...lines(p).map((l) => `  ${l}`), `  ${link(p.id)}`].join("\n");
  const list = (heading: string, items: LetterProduct[]) => (items.length ? [`${heading.toUpperCase()}\n\n${items.map(item).join("\n\n")}`] : []);
  const text = [
    `Рекламно съобщение от ${site.name}`,
    `${title}. Събрахме на едно място ${inside}.`,
    ...list("Промоции", promo),
    ...list("Ново в магазина", fresh),
    ...list("Най-търсени", popular),
    `Безплатна доставка над ${freeFrom} до офис или автомат, при плащане с карта в сайта. ${WITHDRAWAL_DAYS} дни за връщане.`,
    `Въпроси: ${site.phone}, ${site.email}`,
    `${why}\nОтписване: ${leavePage}`,
  ].join("\n\n");

  return {
    subject,
    preheader,
    forToken: (token) => ({
      subject,
      html: html.replaceAll(MARK, token),
      text: text.replaceAll(MARK, token).replaceAll("\u00a0", " "),
      headers: { "List-Unsubscribe": `<${leaveCall.replace(MARK, token)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    }),
  };
}
