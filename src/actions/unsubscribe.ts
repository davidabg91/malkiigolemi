"use server";

import { TRIAL_TOKEN } from "@/lib/letter-mail";
import { resubscribe, unsubscribe } from "@/lib/letters";

/** From the page behind the letter's „Отпиши се“ link. The token in the link is the reader's key; no sign-in is needed. */
export async function leaveLetters(token: string): Promise<boolean> {
  return token === TRIAL_TOKEN || (await unsubscribe(String(token)));
}

/** They pressed it by mistake. */
export async function returnToLetters(token: string): Promise<boolean> {
  return token === TRIAL_TOKEN || (await resubscribe(String(token)));
}
