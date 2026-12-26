"use client";

import { Check, Phone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Called } from "@/lib/order-events";
import { phoneHref } from "@/lib/format";

/** Tells the site about the call; tries again for a while, as the phone may be without internet during it. */
async function saveCall(id: number): Promise<Called | null> {
  for (let i = 0; i < 4; i++) {
    if (i) await new Promise((done) => setTimeout(done, i * 4000));
    try {
      const res = await fetch("/api/admin/called", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }), keepalive: true });
      if (res.ok) return await res.json();
      if (res.status < 500) return null;
    } catch {
      // No connection: another try.
    }
  }
  return null;
}

/**
 * The customer's phone number as a button that dials it. Once pressed it says that the customer was called, and when, to
 * every admin. Above the link that covers an order's card in the list.
 */
export function CallButton({ id, phone, called }: { id: number; phone: string; called: Called | null }) {
  const router = useRouter();
  // What this press brought, until the page itself says it.
  const [mine, setMine] = useState<Called | null>(null);
  const [failed, setFailed] = useState(false);
  if (mine && called && called.at >= mine.at) setMine(null);
  const shown = mine ?? called;
  const href = phoneHref(phone);
  if (!href) return <span className="text-sm">{phone}</span>;

  const press = async () => {
    setFailed(false);
    setMine({ at: Infinity, text: "сега", times: (shown?.times ?? 0) + 1 });
    const saved = await saveCall(id);
    setMine(saved);
    if (saved) router.refresh();
    else setFailed(true);
  };

  const Icon = shown ? Check : Phone;
  return (
    <a
      href={href}
      onClick={press}
      title={shown ? "Звъняно е вече. Натисни, за да звъннеш пак" : "Натисни, за да звъннеш"}
      className={`relative z-10 inline-flex min-h-11 max-w-full items-center gap-2.5 rounded-2xl py-1.5 pl-1.5 pr-4 text-left leading-tight transition active:scale-[.98] ${
        shown ? "bg-[#cdebd3] text-[#0f3d26] hover:brightness-95" : "bg-paper text-ink shadow-soft ring-1 ring-inset ring-ink/15 hover:ring-ink"
      }`}
    >
      <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl text-white ${shown ? "bg-[#0f3d26]" : "bg-[#0b7a12]"}`}>
        <Icon className={`h-[1.125rem] w-[1.125rem] ${shown ? "" : "fill-current"}`} strokeWidth={shown ? 3 : 1.5} aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block text-balance text-[0.95rem] font-bold tabular-nums">{phone}</span>
        <span role="status" className="block text-xs font-semibold">
          {failed ? <span className="text-tomato">Не се записа, че е звъняно</span> : shown ? `Звъняно вече: ${shown.text}${shown.times > 1 ? ` · ${shown.times} пъти` : ""}` : null}
        </span>
      </span>
    </a>
  );
}
