"use client";

import { Heart } from "lucide-react";
import Link from "next/link";
import { useLayoutEffect } from "react";
import type { AdminAlerts } from "@/lib/admin-alerts";
import { AccountButton } from "./AccountButton";

/** A bag with a smile, as in the owner's picture; drawn like the lucide icons beside it. */
export function SmilingBag({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M5.6 7.6h12.8a1.6 1.6 0 0 1 1.6 1.44l.9 9.2A2.5 2.5 0 0 1 18.4 21H5.6a2.5 2.5 0 0 1-2.5-2.76l.9-9.2A1.6 1.6 0 0 1 5.6 7.6Z" />
      <path d="M8.2 7.4V5.2A2.2 2.2 0 0 1 10.4 3h3.2a2.2 2.2 0 0 1 2.2 2.2v2.2" />
      <path d="M8.6 11.8a3.5 3.5 0 0 0 6.8 0" />
    </svg>
  );
}

/** The red number on a tab's icon. */
export function TabBadge({ n, className = "" }: { n: number; className?: string }) {
  return n > 0 ? <span className={`phone-tab-badge ${className}`}>{n > 99 ? "99+" : n}</span> : null;
}

/**
 * What is the visitor's own, along the bottom of a phone's screen: favourites, cart, profile. From the owner's
 * picture (December 2026); on a computer the same three are in the header. On a product's page the capsule holds
 * „Добави в количката“ instead (ProductBuy.tsx), and at the checkout there is none (see HidePhoneBar).
 */
export function PhoneBar({ wishes, count, onCart, alerts, reload }: { wishes: number; count: number; onCart: () => void; alerts: AdminAlerts | null; reload: () => void }) {
  return (
    <nav className="phone-capsule phone-bar" aria-label="Любими, кошница и профил">
      <Link href="/lyubimi" className="phone-tab" aria-label={`Любими продукти (${wishes})`}>
        <span className="phone-tab-icon">
          <Heart strokeWidth={2.1} aria-hidden />
          <TabBadge n={wishes} />
        </span>
        Любими
      </Link>
      <button type="button" onClick={onCart} className="phone-tab" aria-label={`Кошница, ${count} продукта`}>
        <span className="phone-tab-icon">
          <SmilingBag />
          <TabBadge n={count} />
        </span>
        Кошница
      </button>
      <AccountButton alerts={alerts} reload={reload} tab />
    </nav>
  );
}

/** Put on a page that has its own next step (the checkout, paying in the shop): the bar is not shown while it is open. */
export function HidePhoneBar() {
  // Undone also when the page is left but kept in the document.
  useLayoutEffect(() => {
    document.documentElement.dataset.noPhoneBar = "";
    return () => {
      delete document.documentElement.dataset.noPhoneBar;
    };
  }, []);
  return null;
}
