"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { btn } from "@/components/ui";
import { META_PIXEL_ID } from "@/lib/consent";
import { CONSENT_EVENT, CONSENT_OPEN_EVENT, loadPixel, pixelEvent, readConsent, saveConsent } from "@/lib/pixel";

/**
 * The cookie banner and the Meta pixel behind it. Nothing of Meta's loads until the visitor presses
 * „Приемам“; „Отказвам“ is just as easy, and the footer's „Бисквитки“ opens the choice again.
 * Without NEXT_PUBLIC_META_PIXEL_ID the shop has nothing to ask about, and this shows nothing.
 */
export function MetaPixel() {
  const pathname = usePathname();
  const [consent, setConsent] = useState<"1" | "0" | null | undefined>(undefined);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    if (!META_PIXEL_ID) return;
    const read = () => {
      const c = readConsent();
      setConsent(c);
      if (c === "1") loadPixel();
    };
    read();
    const open = () => setAsking(true);
    window.addEventListener(CONSENT_EVENT, read);
    window.addEventListener(CONSENT_OPEN_EVENT, open);
    return () => {
      window.removeEventListener(CONSENT_EVENT, read);
      window.removeEventListener(CONSENT_OPEN_EVENT, open);
    };
  }, []);

  // One page view per page, once the pixel is allowed.
  useEffect(() => {
    if (consent === "1") pixelEvent("PageView");
  }, [consent, pathname]);

  if (!META_PIXEL_ID || consent === undefined || (consent !== null && !asking)) return null;

  const answer = (value: "1" | "0") => {
    const withdrawn = value === "0" && consent === "1";
    saveConsent(value);
    setAsking(false);
    // The pixel's script cannot be unloaded: a fresh page is the only page without it.
    if (withdrawn) location.reload();
  };

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="consent-title"
      className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-xl animate-rise rounded-3xl border border-line bg-paper p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-lift sm:bottom-6"
    >
      <p id="consent-title" className="font-display text-base font-semibold">
        Бисквитки за реклама
      </p>
      <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">
        С твое съгласие ползваме пиксела на Meta (Facebook), за да мерим кои реклами водят до поръчки и да ти показваме по-подходящи.
        Без него сайтът работи напълно.{" "}
        <Link href="/poveritelnost#biskvitki" className="font-medium text-ink underline underline-offset-2">
          Повече
        </Link>
      </p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => answer("0")} className={btn.ghost}>
          Отказвам
        </button>
        <button type="button" onClick={() => answer("1")} className={btn.primary}>
          Приемам
        </button>
      </div>
    </div>
  );
}

/** The footer's link that opens the cookie choice again; nothing when the shop has no pixel. */
export function ConsentLink({ className }: { className?: string }) {
  if (!META_PIXEL_ID) return null;
  return (
    <button type="button" onClick={() => window.dispatchEvent(new Event(CONSENT_OPEN_EVENT))} className={className}>
      Бисквитки
    </button>
  );
}
