"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { btn } from "@/components/ui";
import type { GroupProduct } from "@/lib/group";
import { GroupCard } from "./GroupCard";
import { GROUP_EVENT } from "./GroupLink";

/** The window about the Facebook group, over whatever page is open; any GroupLink opens it. */
export function GroupWindow() {
  const heading = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [opened, setOpened] = useState(false);
  const [open, setOpen] = useState(false);
  const [products, setProducts] = useState<GroupProduct[] | null>(null);
  const close = () => dialog.current?.close();

  useEffect(() => {
    const onOpen = (e: Event) => {
      if (!dialog.current) return;
      e.preventDefault();
      setOpened(true);
      setOpen(true);
      if (!dialog.current.open) dialog.current.showModal();
    };
    window.addEventListener(GROUP_EVENT, onOpen);
    return () => window.removeEventListener(GROUP_EVENT, onOpen);
  }, []);

  // The page behind stays where it was.
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = before;
    };
  }, [open]);

  // Asked for when it is first opened, so that no page waits for it. Without an answer the window does without them.
  useEffect(() => {
    if (!opened) return;
    const ctrl = new AbortController();
    fetch("/api/group", { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : []))
      .then(setProducts)
      .catch(() => !ctrl.signal.aborted && setProducts([]));
    return () => ctrl.abort();
  }, [opened]);

  return (
    <dialog
      ref={dialog}
      onClose={() => setOpen(false)}
      aria-labelledby={heading}
      onClick={(e) => {
        // Beside the window, or a link to another page of the shop.
        const link = (e.target as Element).closest("a");
        if (e.target === dialog.current || (link && link.target !== "_blank")) close();
      }}
      className="m-0 mt-auto max-h-[92dvh] w-full max-w-none flex-col overflow-hidden rounded-t-[2rem] bg-paper p-0 text-ink shadow-lift open:flex backdrop:bg-ink/60 sm:m-auto sm:max-h-[90dvh] sm:max-w-xl sm:rounded-[2rem]"
    >
      {opened && (
        <>
          <button type="button" onClick={close} aria-label="Затвори" className="absolute right-3 top-3 z-10 grid h-11 w-11 place-items-center rounded-full bg-paper/90 text-ink shadow-soft hover:bg-sand">
            <X className="h-5 w-5" aria-hidden />
          </button>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <GroupCard products={products} titleId={heading} />
          </div>
          <div className="border-t border-line bg-paper px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:px-8">
            <button type="button" onClick={close} className={`${btn.primary} w-full`}>
              Продължи с пазаруването
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
