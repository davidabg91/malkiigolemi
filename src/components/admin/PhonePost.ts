"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { copyText } from "@/components/ShareButton";

/*
 * A post in the Facebook group made from the admin's own phone, without the browser extension: the phone's share
 * sheet opens with the product's picture, the admin picks Facebook and the group, and publishes. Facebook takes the
 * picture but not words handed to it by another app (Meta's rules), so the post's text also goes on the clipboard:
 * a long press in Facebook's box and „Постави“ puts it in.
 */

/**
 * Whether this is a phone (or tablet) whose share sheet takes pictures. A computer's share dialog (Windows has one)
 * rarely holds Facebook, so a mouse-driven screen counts as no. False on the server.
 */
function picturesShareable() {
  try {
    if (!matchMedia("(pointer: coarse)").matches) return false;
    return Boolean(navigator.canShare?.({ files: [new File([new Uint8Array(1)], "a.jpg", { type: "image/jpeg" })] }));
  } catch {
    return false;
  }
}

const noChange = () => () => {};

export function useCanSharePictures() {
  return useSyncExternalStore(noChange, picturesShareable, () => false);
}

/** The product's picture for the post, fetched ahead (the share sheet must open right on the tap). */
export function usePostPhoto(productId: number, enabled: boolean) {
  const [file, setFile] = useState<File | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let off = false;
    fetch(`/api/admin/post-photo/${productId}`)
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => {
        if (!off && b) setFile(new File([b], `produkt-${productId}.${b.type === "image/png" ? "png" : "jpg"}`, { type: b.type }));
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [productId, enabled]);
  return file;
}

export const PHONE_POST_HINT = "Отваря менюто за споделяне със снимката. Избери Facebook и групата, после задръж пръст в полето за текст и натисни „Постави“: текстът вече е копиран.";

/** Copies the text and opens the share sheet with the picture. Returns false when nothing was shared. */
export async function sharePostFromPhone(file: File, text: string, title: string) {
  void copyText(text);
  toast.info("Текстът е копиран. Във Facebook избери групата, задръж пръст в полето за текст и натисни „Постави“.", { duration: 15000 });
  try {
    await navigator.share({ files: [file], text, title });
    return true;
  } catch (e) {
    if ((e as Error)?.name !== "AbortError") toast.error("Телефонът не отвори менюто за споделяне. Опитай пак.");
    return false;
  }
}
