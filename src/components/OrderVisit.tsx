"use client";

import { useEffect } from "react";

/**
 * Tells the shop that the customer opened the page of an order that waits for its payment, and whether from the link
 * in our e-mail. From the browser and not from the server, so that programs that only fetch the link do not count.
 */
export function OrderVisit({ number, from }: { number: string; from: "imeil" | "stripe" | "drugo" }) {
  useEffect(() => {
    if (navigator.doNotTrack === "1") return;
    const body = JSON.stringify({ number, from });
    const send = () => {
      if (!navigator.sendBeacon?.("/api/order-visit", body)) fetch("/api/order-visit", { method: "POST", body, keepalive: true }).catch(() => {});
    };
    if (document.visibilityState === "visible") return send();
    // Opened in the background (or drawn ahead of time): it counts once it is looked at.
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", onVisible);
      send();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [number, from]);
  return null;
}
