"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import { assertAdmin } from "@/lib/auth";
import { LETTER_AUDIENCES, LETTER_PER_DAY_LIMITS, LETTER_SUBJECT_LENGTH, letterAddress } from "@/lib/letter-plan";
import { TRIAL_TOKEN } from "@/lib/letter-mail";
import { letterPool, isReduced } from "@/lib/letter-products";
import { getLetterSettings, LETTER_TAG, nextLetter, saveLetterSettings, unsubscribeAddress } from "@/lib/letters";
import { mailConfigured, openBulkMail } from "@/lib/mail";

/** Админ → Седмично писмо. Every change is saved at once: there is no form to forget to save. */

export async function setLetterEnabled(on: boolean) {
  await assertAdmin();
  await saveLetterSettings(on ? { enabled: true, enabledAt: Date.now() } : { enabled: false });
  refresh();
}

const kind = z.enum(["promo", "fresh"]);
const idList = z.array(z.number().int().positive()).max(5);

/** The admin's own order for one half of the next letter; null gives the choice back. `out` is what they took away. */
export async function saveLetterPicks(half: "promo" | "fresh", ids: number[] | null, out?: number) {
  await assertAdmin();
  const which = kind.parse(half);
  const list = idList.nullable().parse(ids);
  const { picks } = await getLetterSettings();
  const not = list === null ? [] : [...new Set([...picks.not, ...(out ? [z.number().int().positive().parse(out)] : [])])].filter((id) => !list.includes(id));
  await saveLetterSettings({ picks: { ...picks, [which]: list, not } });
  refresh();
}

export type LetterCandidate = { id: number; name: string; image: string | null; price: number; oldPrice: number | null; percent: number; from: boolean };

/** What can take a place in the letter: for the discounts only products that are really reduced now. */
export async function letterCandidates(half: "promo" | "fresh", q: string): Promise<LetterCandidate[]> {
  await assertAdmin();
  const words = String(q).toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
  const pool = (await letterPool()).filter((p) => (kind.parse(half) === "fresh" || isReduced(p)) && words.every((w) => p.name.toLowerCase().includes(w)));
  pool.sort(half === "promo" ? (a, b) => b.percent - a.percent || b.id - a.id : (a, b) => Number(b.isNew) - Number(a.isNew) || b.createdAt.getTime() - a.createdAt.getTime());
  return pool.slice(0, 60).map(({ id, name, image, price, oldPrice, percent, from }) => ({ id, name, image, price, oldPrice, percent, from }));
}

export async function saveLetterSubject(subject: string) {
  await assertAdmin();
  await saveLetterSettings({ subject: String(subject).replace(/\s+/g, " ").trim().slice(0, LETTER_SUBJECT_LENGTH) });
  refresh();
}

export async function saveLetterRules(rules: { audience: string; perDay: number }): Promise<{ error?: string }> {
  await assertAdmin();
  const [least, most] = LETTER_PER_DAY_LIMITS;
  const parsed = z.object({ audience: z.enum(LETTER_AUDIENCES), perDay: z.number().int().min(least).max(most) }).safeParse(rules);
  if (!parsed.success) return { error: `Писмата на ден са число от ${least} до ${most}.` };
  await saveLetterSettings(parsed.data);
  updateTag(LETTER_TAG);
  refresh();
  return {};
}

/** The next letter as it stands now, to one address the admin typed. Its links open the shop and count nothing. */
export async function sendTrialLetter(to: string): Promise<{ to?: string; error?: string }> {
  await assertAdmin();
  const address = letterAddress(to);
  if (!address) return { error: "Въведи валиден имейл." };
  if (!mailConfigured()) return { error: "Имейлите на сайта още не са настроени." };
  const { content } = await nextLetter();
  if (!content) return { error: "Няма достатъчно продукти за писмо." };
  const box = openBulkMail();
  const result = await box.send({ to: address, ...content.forToken(TRIAL_TOKEN) });
  box.close();
  if (result.state === "sent") return { to: address };
  console.error("Trial letter failed:", result.detail?.replaceAll(address, "…"));
  return { error: `Пощата не го прие: ${result.detail ?? "няма отговор"}` };
}

/** For a customer who asked the shop not to be written to. */
export async function unsubscribeByHand(email: string): Promise<{ error?: string }> {
  await assertAdmin();
  if (!(await unsubscribeAddress(String(email)))) return { error: "Въведи валиден имейл." };
  refresh();
  return {};
}
