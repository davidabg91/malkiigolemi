/** Words that belong to the one after them („и парфюми“, „за коса“), so a line never ends with one. */
const LEANING = new Set(["и", "в", "във", "с", "със", "за", "от", "до", "на", "по", "без", "към", "при", "или", "да", "я", "не", "най"]);

/** And those that belong to the one before them („Откажете се“), so a line never begins with one. */
const TRAILING = new Set(["се", "си", "ли"]);

/** Up to this many letters a title stays on one line („Бебе и дете“, „За нас“). */
const ONE_LINE = 11;

/**
 * A page's title in the two lines of its heading (see BandHeading.tsx): the first in black, the second on the red band.
 * Split between two words so that the longer of the two is as short as it can be. A title of one word has no `lead`.
 */
export function splitTitle(title: string): { lead: string; band: string } {
  const words = title.trim().split(/\s+/);
  const whole = words.join(" ");
  let best = { lead: "", band: whole };
  if (whole.length <= ONE_LINE) return best;
  for (let i = 1; i < words.length; i++) {
    if (LEANING.has(words[i - 1].toLowerCase()) || TRAILING.has(words[i].toLowerCase())) continue;
    const lead = words.slice(0, i).join(" ");
    const band = words.slice(i).join(" ");
    if (Math.max(lead.length, band.length) < Math.max(best.lead.length, best.band.length)) best = { lead, band };
  }
  return best;
}
