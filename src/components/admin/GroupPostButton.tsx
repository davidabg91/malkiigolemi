"use client";

import { Loader2, Smartphone } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { productPostText, shareProductNow } from "@/actions/fb-share";
import { FacebookIcon } from "@/components/ui";
import { nudgeFbExtension } from "./FbShareMarker";
import { sharePostFromPhone, useCanSharePictures, usePostPhoto } from "./PhonePost";

const item = "flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-sand focus-visible:bg-sand disabled:opacity-60";

/**
 * „В групата“ among the admin's buttons on a product's page in the shop. On a phone (a share sheet that takes
 * pictures) it offers two ways: from this phone (picture and copied text, the admin publishes) or through the browser
 * extension on the computer. Elsewhere it goes straight to the extension.
 */
export function GroupPostButton({ id, name }: { id: number; name: string }) {
  const phone = useCanSharePictures();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const wrap = useRef<HTMLDivElement>(null);
  // Fetched as soon as the menu opens: the share sheet must open right on the tap.
  const photo = usePostPhoto(id, phone && open);

  useEffect(() => {
    if (!open || text !== null) return;
    let off = false;
    productPostText(id).then((r) => {
      if (off) return;
      if ("text" in r) setText(r.text);
      else toast.error(r.error);
    });
    return () => {
      off = true;
    };
  }, [open, text, id]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    window.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", escape);
    };
  }, [open]);

  const viaExtension = () => {
    if (!confirm(`Да публикува ли разширението „${name}“ в групата във Facebook? Текстът е от описанието и цената. Можеш да го промениш в „Редактирай артикула“.`)) return;
    start(async () => {
      const result = await shareProductNow(id);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Добавено. Разширението ще го публикува в групата до няколко минути.");
        nudgeFbExtension(Date.now());
      }
    });
  };

  const ready = Boolean(text && photo);

  return (
    <div ref={wrap} className="relative">
      <button
        type="button"
        onClick={() => (phone ? setOpen((o) => !o) : viaExtension())}
        disabled={pending}
        aria-haspopup={phone ? "menu" : undefined}
        aria-expanded={phone ? open : undefined}
        className="inline-flex items-center gap-1.5 rounded-full border border-forest/30 bg-paper px-3 py-1.5 text-xs font-semibold text-forest shadow-soft transition hover:bg-forest hover:text-white disabled:opacity-50"
        title="Публикувай продукта в групата във Facebook"
      >
        {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FacebookIcon className="h-3.5 w-3.5" />}
        <span>В групата</span>
      </button>
      {open && (
        // A sheet at the bottom of a phone's screen; a small menu under the button on a wider one.
        <div
          role="menu"
          aria-label="Как да се публикува в групата"
          className="fixed inset-x-3 bottom-3 z-50 rounded-2xl bg-paper p-2 shadow-lift ring-1 ring-line sm:absolute sm:inset-x-auto sm:bottom-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80"
        >
          <button
            type="button"
            role="menuitem"
            disabled={!ready}
            onClick={() => {
              if (!text || !photo) return;
              setOpen(false);
              void sharePostFromPhone(photo, text, name);
            }}
            className={item}
          >
            {ready ? <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-forest" aria-hidden /> : <Loader2 className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-forest" aria-hidden />}
            <span>
              <span className="block text-sm font-semibold">От този телефон</span>
              <span className="block text-xs text-ink-soft">Отваря споделянето със снимката и копира текста. Избери Facebook и групата, задръж пръст в полето и „Постави“.</span>
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              viaExtension();
            }}
            className={item}
          >
            <FacebookIcon className="mt-0.5 h-5 w-5 shrink-0 text-forest" />
            <span>
              <span className="block text-sm font-semibold">Чрез разширението</span>
              <span className="block text-xs text-ink-soft">Компютърът с разширението публикува поста сам, до няколко минути.</span>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
