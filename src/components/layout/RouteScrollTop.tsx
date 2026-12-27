"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { watchBack } from "@/lib/went-back";

/** How many pages of the shop were opened since the site was loaded. */
let opened = 0;

/** Whether "back" leads to another page of the shop rather than out of it. */
export const cameFromShop = () => opened > 1;

/**
 * Ensures that whenever navigating to a new route in the shop,
 * the scroll position is instantly and reliably reset to the very top (0, 0),
 * unless navigating to a specific hash anchor.
 */
export function RouteScrollTop() {
  const pathname = usePathname();
  useEffect(watchBack, []);

  useEffect(() => {
    opened += 1;
    if (!window.location.hash) {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }
  }, [pathname]);

  return null;
}
