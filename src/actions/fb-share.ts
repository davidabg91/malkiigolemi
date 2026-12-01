"use server";

import { refresh } from "next/cache";
import { assertAdmin } from "@/lib/auth";
import { cancelFbShare, FB_SHARE_MAX_TEXT, queueFbShare, retryFbShare, saveFbShareSettings, shareProduct, shareText } from "@/lib/fb-share";

export type FbShareFormState = { ok?: boolean; error?: string } | undefined;

/** „Публикувай в групата“ on a product's page in the admin, with the text as the admin left it. */
export async function shareProductToGroup(productId: number, _prev: FbShareFormState, formData: FormData): Promise<FbShareFormState> {
  await assertAdmin();
  const text = String(formData.get("text") ?? "");
  if (text.trim().length > FB_SHARE_MAX_TEXT) return { error: `Текстът е по-дълъг от ${FB_SHARE_MAX_TEXT} знака.` };
  const result = await queueFbShare(productId, text);
  if ("error" in result) return { error: result.error };
  refresh();
  return { ok: true };
}

/** The same from the product's page in the shop: the text the site writes from the product. */
export async function shareProductNow(productId: number): Promise<FbShareFormState> {
  await assertAdmin();
  const result = await queueFbShare(productId, null);
  if ("error" in result) return { error: result.error };
  refresh();
  return { ok: true };
}

/** The post's text as the site writes it from the product, for a post made from the admin's phone. */
export async function productPostText(productId: number): Promise<{ text: string } | { error: string }> {
  await assertAdmin();
  const product = await shareProduct(productId);
  if (!product) return { error: "Продуктът не е намерен." };
  return { text: shareText(product) };
}

export async function cancelProductShare(id: number): Promise<void> {
  await assertAdmin();
  await cancelFbShare(id);
  refresh();
}

export async function retryProductShare(id: number): Promise<FbShareFormState> {
  await assertAdmin();
  const result = await retryFbShare(id);
  if ("error" in result) return { error: result.error };
  refresh();
  return { ok: true };
}

/** Админ → От Facebook: whether new products go up in the group by themselves. */
export async function saveFbShareSettingsForm(_prev: FbShareFormState, formData: FormData): Promise<FbShareFormState> {
  await assertAdmin();
  await saveFbShareSettings({ auto: formData.get("auto") === "on" });
  refresh();
  return { ok: true };
}
