"use client";

import { Check, Copy, Loader2, Play, Power, Puzzle } from "lucide-react";
import { useState, useSyncExternalStore, useTransition } from "react";
import { pauseFbBot } from "@/actions/facebook";

const EXTENSIONS = "chrome://extensions";
/** The extension opens Chrome's page of extensions for the site from this version on (extension/site.js). */
const OPENS_FROM = [1, 9, 0];

// The extension marks the key element when it connects (see FbExtensionCard) and fires this event.
const subscribe = (onChange: () => void) => {
  window.addEventListener("fb-extension-connected", onChange);
  return () => window.removeEventListener("fb-extension-connected", onChange);
};
const installedVersion = () => document.getElementById("fb-extension-key")?.dataset.connected ?? "";
const atLeast = (version: string, min: number[]) => {
  const v = version.split(".").map(Number);
  for (let i = 0; i < min.length; i++) if ((v[i] ?? 0) !== min[i]) return (v[i] ?? 0) > min[i];
  return true;
};

/**
 * Админ → От Facebook, at the top: the bot's main switch and the way to the extension in Chrome.
 *
 * „Спри бота“ / „Пусни бота“ is kept on the site, so it works from a phone too: while stopped, the extension gets
 * nothing to do by itself. „Разширението в Chrome“ opens chrome://extensions, where it is switched off altogether:
 * a web page may not open that address, so the extension does it; without it (or with an older one) the address is
 * copied to paste in the address bar.
 */
export function FbBotPower({ paused }: { paused: boolean }) {
  const [off, setOff] = useState(paused);
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const installed = useSyncExternalStore(subscribe, installedVersion, () => "");
  const canOpen = installed !== "" && atLeast(installed, OPENS_FROM);

  const flip = () => {
    const next = !off;
    setOff(next);
    setFailed(false);
    start(async () => {
      try {
        await pauseFbBot(next);
      } catch {
        setOff(!next);
        setFailed(true);
      }
    });
  };

  const openExtensions = () => {
    if (canOpen) {
      window.dispatchEvent(new Event("fb-extension-open-extensions"));
      return;
    }
    void navigator.clipboard?.writeText(EXTENSIONS).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 6000);
    });
  };

  return (
    <div className="flex flex-col items-stretch gap-2 sm:items-end">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={flip}
          disabled={pending}
          aria-pressed={!off}
          className={`inline-flex min-h-11 items-center gap-2 rounded-full px-5 font-semibold shadow-soft transition disabled:opacity-60 ${off ? "bg-[#1f8a4c] text-white hover:opacity-90" : "bg-tomato text-white hover:opacity-90"}`}
        >
          {pending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : off ? <Play className="h-5 w-5" aria-hidden /> : <Power className="h-5 w-5" aria-hidden />}
          {off ? "Пусни бота" : "Спри бота"}
        </button>
        <button type="button" onClick={openExtensions} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-paper px-5 font-semibold shadow-soft transition hover:border-ink">
          {copied ? <Check className="h-5 w-5 text-[#1f8a4c]" aria-hidden /> : canOpen ? <Puzzle className="h-5 w-5" aria-hidden /> : <Copy className="h-5 w-5" aria-hidden />}
          Разширението в Chrome
        </button>
      </div>
      <p className="max-w-md text-xs text-ink-soft sm:text-right">
        {off ? "Ботът е спрян: не събира сам, не пише и не публикува." : "Ботът работи. „Спри бота“ го спира веднага, и от телефон."}{" "}
        {copied
          ? `Адресът ${EXTENSIONS} е копиран: постави го в адресната лента на Chrome и натисни Enter.`
          : canOpen
            ? "Вторият бутон отваря страницата на Chrome, където разширението се изключва изцяло."
            : `Вторият бутон копира адреса ${EXTENSIONS}: постави го в адресната лента (с версия 1.9.0 на разширението се отваря направо).`}
      </p>
      {failed && (
        <p role="alert" className="text-xs font-medium text-tomato">
          Не се запази. Опитай пак.
        </p>
      )}
    </div>
  );
}
