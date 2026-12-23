"use server";

import { refresh } from "next/cache";
import { assertAdmin } from "@/lib/auth";
import { panelKeyProblem, savePanelKey } from "@/lib/card-panel";
import { isOwnKey } from "@/lib/panel-key-check";
import { registerWalletDomain } from "@/lib/wallet-domain";

export type PanelKeyState = { error: string } | null;

/** Админ → Плащания: the key that brings the card form into the shop. */
export async function turnPanelOn(_prev: PanelKeyState, form: FormData): Promise<PanelKeyState> {
  await assertAdmin();
  const key = String(form.get("key") ?? "").trim();
  const error = panelKeyProblem(key);
  if (error) return { error };
  // With another account's key every customer would see an error instead of the fields for the card.
  const own = await isOwnKey(key);
  if (own === null) return { error: "Stripe не отговори и ключът не е проверен. Опитай пак след малко." };
  if (!own) return { error: "Stripe не приема този ключ за профила на магазина. Копирай го отново от същия профил, в който идват плащанията." };
  await savePanelKey(key);
  refresh();
  return null;
}

/** Customers go to Stripe's page again. */
export async function turnPanelOff() {
  await assertAdmin();
  await savePanelKey(null);
  refresh();
}

/** Tells Stripe that this shop's address may show Apple Pay and Google Pay. */
export async function turnWalletsOn(): Promise<PanelKeyState> {
  await assertAdmin();
  try {
    await registerWalletDomain();
  } catch (e) {
    console.error("Wallet domain not registered", e);
    return { error: "Stripe не прие адреса на сайта. Опитай пак след малко." };
  }
  refresh();
  return null;
}
