"use client";

import { Check, Copy, Loader2, RotateCcw, Smartphone, X } from "lucide-react";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { cancelProductShare, retryProductShare, shareProductToGroup } from "@/actions/fb-share";
import { FacebookIcon, btn } from "@/components/ui";
import { nudgeFbExtension } from "./FbShareMarker";
import { PHONE_POST_HINT, sharePostFromPhone, useCanSharePictures, usePostPhoto } from "./PhonePost";

/**
 * The text of the product's post in the Facebook group, as the site writes it from the product, to change if the
 * admin likes, the button that puts it in line for the browser extension and, on a phone, the one that opens the
 * phone's share sheet with the picture (PhonePost).
 */
export function FbShareForm({ productId, name, text, canPost }: { productId: number; name: string; text: string; canPost: boolean }) {
  const [state, action, pending] = useActionState(shareProductToGroup.bind(null, productId), undefined);
  const box = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState(false);
  const phone = useCanSharePictures();
  const photo = usePostPhoto(productId, phone && canPost);

  useEffect(() => {
    if (state?.ok) {
      toast.success("Добавено. Разширението ще го публикува в групата до няколко минути.");
      nudgeFbExtension(Date.now());
    } else if (state?.error) toast.error(state.error);
  }, [state]);

  return (
    <form action={action}>
      <label htmlFor={`fb-share-${productId}`} className="mb-1.5 flex items-baseline justify-between gap-3 text-sm font-medium">
        Текст на поста
        <button
          type="button"
          onClick={() => {
            if (box.current) box.current.value = text;
          }}
          className="text-xs font-semibold text-forest hover:underline"
        >
          Върни текста от продукта
        </button>
      </label>
      {/* A new text from the product (it was saved with other words) starts the field over. */}
      <textarea key={text} ref={box} id={`fb-share-${productId}`} name="text" defaultValue={text} rows={10} maxLength={5000} className="field min-h-48 font-[inherit] leading-relaxed" />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {phone && (
          <button
            type="button"
            disabled={!canPost || !photo}
            onClick={() => photo && sharePostFromPhone(photo, box.current?.value ?? text, name)}
            className={btn.primary}
          >
            {photo || !canPost ? <Smartphone className="h-5 w-5" aria-hidden /> : <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
            Сподели от телефона
          </button>
        )}
        <button type="submit" disabled={pending || !canPost} className={phone ? btn.ghost : btn.primary}>
          {pending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <FacebookIcon className="h-5 w-5" />}
          {phone ? "Чрез разширението" : "Публикувай в групата"}
        </button>
        <button
          type="button"
          className={btn.ghost}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(box.current?.value ?? text);
              setCopied(true);
              setTimeout(() => setCopied(false), 2500);
            } catch {
              toast.error("Браузърът не позволи копиране. Маркирай текста и го копирай.");
            }
          }}
        >
          {copied ? <Check className="h-5 w-5" aria-hidden /> : <Copy className="h-5 w-5" aria-hidden />}
          {copied ? "Копирано" : "Копирай текста"}
        </button>
      </div>
      {phone && canPost && <p className="mt-2 text-xs text-ink-soft">{PHONE_POST_HINT} „Чрез разширението“ го публикува компютърът с разширението, без теб.</p>}
    </form>
  );
}

/** „Откажи“ for a post that still waits, „Опитай пак“ for one that did not go up. */
export function FbShareRowButton({ id, kind }: { id: number; kind: "cancel" | "retry" }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          if (kind === "cancel") return cancelProductShare(id);
          const result = await retryProductShare(id);
          if (result?.error) toast.error(result.error);
          else {
            toast.success("Добавено отново. Разширението ще го публикува до няколко минути.");
            nudgeFbExtension(Date.now());
          }
        })
      }
      className="inline-flex items-center gap-1 text-xs font-semibold text-forest hover:underline disabled:opacity-50"
    >
      {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : kind === "cancel" ? <X className="h-3.5 w-3.5" aria-hidden /> : <RotateCcw className="h-3.5 w-3.5" aria-hidden />}
      {kind === "cancel" ? "Откажи" : "Опитай пак"}
    </button>
  );
}
