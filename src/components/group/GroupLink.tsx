"use client";

import Link from "next/link";
import type { ReactNode } from "react";

/** Asks the window about the group (GroupWindow) to open; it answers by cancelling the event. */
export const GROUP_EVENT = "group-window";

/**
 * Every button about the Facebook group. It opens a window here in the shop: whoever is sent to Facebook rarely
 * comes back. Where there is no window (or no scripts yet) it is a plain link to the page about the group.
 */
export function GroupLink({ className, label, onOpen, children }: { className?: string; label?: string; onOpen?: () => void; children: ReactNode }) {
  return (
    <Link
      href="/facebook"
      prefetch={false}
      aria-label={label}
      className={className}
      onClick={(e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        onOpen?.();
        if (!window.dispatchEvent(new Event(GROUP_EVENT, { cancelable: true }))) e.preventDefault();
      }}
    >
      {children}
    </Link>
  );
}
