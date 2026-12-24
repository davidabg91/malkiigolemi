"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { btn } from "@/components/ui";
import { META_PIXEL_ID } from "@/lib/consent";
import { CONSENT_EVENT, CONSENT_OPEN_EVENT, loadPixel, pixelEvent, readConsent, saveConsent, useConsentAsking } from "@/lib/pixel";

/** The page's address holds the reader's own key to the weekly letter, and the pixel tells Meta the address. */
const isPrivate = (path: string) => path.startsWith("/otpisvane/");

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
      if (c === "1" && !isPrivate(location.pathname)) loadPixel();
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
    if (consent !== "1" || isPrivate(pathname)) return;
    loadPixel();
    pixelEvent("PageView");
  }, [consent, pathname]);

  const shown = Boolean(META_PIXEL_ID) && consent !== undefined && (consent === null || asking);
  useEffect(() => useConsentAsking.setState({ asking: shown }), [shown]);

  if (!shown) return null;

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
      className="consent-card fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-xl animate-rise rounded-3xl border border-line bg-paper p-4 shadow-lift sm:bottom-6 sm:p-5"
    >
      <p id="consent-title" className="font-display text-[0.95rem] font-semibold sm:text-base">
        Бисквитки за реклама
      </p>
      <p className="mt-1 text-[0.8rem] leading-snug text-ink-soft sm:text-sm sm:leading-relaxed">
        С твое съгласие ползваме пиксела на Meta (Facebook), за да мерим рекламите си и да ти показваме по-подходящи.
        Без него сайтът работи напълно.{" "}
        <Link href="/poveritelnost#biskvitki" className="font-medium text-ink underline underline-offset-2">
          Повече
        </Link>
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => answer("0")} className={btn.sm}>
          Отказвам
        </button>
        <button type="button" onClick={() => answer("1")} className={btn.smPrimary}>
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
