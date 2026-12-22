"use client";

import { create } from "zustand";
import { CONSENT_COOKIE, CONSENT_MAX_AGE, META_PIXEL_ID } from "./consent";

type Fbq = ((...args: unknown[]) => void) & { callMethod?: (...a: unknown[]) => void; queue: unknown[]; loaded?: boolean; version?: string; push?: unknown; disablePushState?: boolean };

declare global {
  interface Window {
    fbq?: Fbq;
    _fbq?: Fbq;
  }
}

/** "1", "0" or null while the visitor has not answered the banner. */
export function readConsent(): "1" | "0" | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${CONSENT_COOKIE}=([01])`));
  return m ? (m[1] as "1" | "0") : null;
}

export const CONSENT_EVENT = "mg-consent";
/** Opens the banner again, from the footer's "Бисквитки" link. */
export const CONSENT_OPEN_EVENT = "mg-consent-open";

/** Whether the banner is on screen now: the product page keeps its buy bar in reach under it. */
export const useConsentAsking = create<{ asking: boolean }>(() => ({ asking: false }));

export function saveConsent(value: "1" | "0") {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${CONSENT_COOKIE}=${value}; Max-Age=${CONSENT_MAX_AGE}; Path=/; SameSite=Lax${secure}`;
  if (value === "0") {
    // Withdrawn: the pixel's own cookies go too, and the page reloads without the pixel.
    for (const name of ["_fbp", "_fbc"]) {
      document.cookie = `${name}=; Max-Age=0; Path=/`;
      document.cookie = `${name}=; Max-Age=0; Path=/; Domain=.${location.hostname.replace(/^www\./, "")}`;
    }
  }
  window.dispatchEvent(new Event(CONSENT_EVENT));
}

/** Loads Meta's pixel script once, with the standard snippet. Only after the visitor allowed it. */
export function loadPixel() {
  if (!META_PIXEL_ID || window.fbq) return;
  const fbq = function (...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue.push(args);
  } as Fbq;
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = "2.0";
  fbq.queue = [];
  // Page views are sent by MetaPixel on every route change; the pixel's own history watching would count them twice.
  fbq.disablePushState = true;
  window.fbq = fbq;
  if (!window._fbq) window._fbq = fbq;
  const s = document.createElement("script");
  s.async = true;
  s.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.appendChild(s);
  fbq("init", META_PIXEL_ID);
}

/**
 * Sends a standard pixel event, only when the pixel is on (the visitor allowed it).
 * `eventId` lets Meta match it with the same event sent from the server (lib/meta-capi.ts) and count it once.
 */
export function pixelEvent(name: string, params?: Record<string, unknown>, eventId?: string) {
  if (!META_PIXEL_ID || typeof window === "undefined" || readConsent() !== "1") return;
  // A page's own events may run before MetaPixel has loaded the script; the queue keeps them until it is in.
  loadPixel();
  if (!window.fbq) return;
  if (eventId) window.fbq("track", name, params ?? {}, { eventID: eventId });
  else window.fbq("track", name, params ?? {});
}
