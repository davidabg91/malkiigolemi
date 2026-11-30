"use client";

import { X, ZoomIn } from "lucide-react";
import { type ReactNode, useRef } from "react";

/**
 * A small product picture that opens large on a click (the admin's order page): the same picture drawn big in a
 * window over the page, closed with ✕, Esc or a click beside it. The large copy is only downloaded when opened.
 */
export function ZoomPicture({ children, large, label }: { children: ReactNode; large: ReactNode; label: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="group relative block cursor-zoom-in rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
        aria-label={`Уголеми снимката: ${label}`}
        title="Уголеми снимката"
      >
        {children}
        <span className="pointer-events-none absolute bottom-0.5 right-0.5 grid h-5 w-5 place-items-center rounded-full bg-paper/90 text-ink opacity-70 shadow-sm transition group-hover:opacity-100" aria-hidden>
          <ZoomIn className="h-3 w-3" />
        </span>
      </button>
      <dialog
        ref={dialog}
        onClick={(e) => {
          // A click on the dark backdrop (the dialog itself, not its content) closes it.
          if (e.target === dialog.current) dialog.current?.close();
        }}
        className="m-auto w-[min(92vw,48rem)] overflow-hidden rounded-tile bg-paper p-0 shadow-2xl backdrop:bg-ink/75"
        aria-label={label}
      >
        <div className="relative grid place-items-center bg-[#f5f5f4] p-4 sm:p-6">
          {large}
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-full bg-paper text-ink shadow-soft transition hover:bg-sand"
            aria-label="Затвори"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <p className="px-5 py-3 text-sm font-semibold">{label}</p>
      </dialog>
    </>
  );
}
