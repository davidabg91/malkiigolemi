"use client";

import { Mail, X } from "lucide-react";
import { useRef, useState } from "react";

/** A button that opens the e-mail to the customer over the page, as the customer sees it. The letter is only looked at: its links do nothing here. */
export function MailPreview({ orderId, to, subject, label }: { orderId: number; to: string; subject: string; label: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  // The letter is downloaded when it is opened for the first time.
  const [opened, setOpened] = useState(false);
  const [height, setHeight] = useState<number>();
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpened(true);
          dialog.current?.showModal();
        }}
        className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-full border border-ink/20 bg-paper px-4 text-sm font-semibold text-ink shadow-xs transition hover:bg-sand"
      >
        <Mail className="h-4 w-4" aria-hidden />
        {label}
      </button>
      <dialog
        ref={dialog}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current?.close();
        }}
        aria-labelledby={`mail-preview-${orderId}`}
        className="m-0 h-dvh max-h-none w-full max-w-none flex-col bg-paper p-0 text-ink open:flex backdrop:bg-ink/60 sm:m-auto sm:h-[90dvh] sm:max-w-2xl sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-6">
          <div className="min-w-0">
            <p className="break-words text-sm text-ink-soft">До {to}</p>
            <h2 id={`mail-preview-${orderId}`} className="font-display text-lg font-semibold leading-snug">
              {subject}
            </h2>
          </div>
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Затвори" className="-mr-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-sand hover:text-ink">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {opened && (
            <iframe
              src={`/api/admin/order-mail/${orderId}`}
              title={`Имейлът „${subject}“`}
              // No scripts and no links; the same origin only so that its height can be measured.
              sandbox="allow-same-origin"
              tabIndex={-1}
              onLoad={(e) => setHeight(e.currentTarget.contentDocument?.documentElement.scrollHeight)}
              style={{ height }}
              className="pointer-events-none block min-h-full w-full border-0"
            />
          )}
        </div>
      </dialog>
    </>
  );
}
