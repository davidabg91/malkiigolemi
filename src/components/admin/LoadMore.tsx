"use client";

import { ChevronDown, Loader2 } from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { btn } from "@/components/ui";

function Label({ text }: { text: string }) {
  const { pending } = useLinkStatus();
  return (
    <>
      {pending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <ChevronDown className="h-5 w-5" aria-hidden />}
      <span role="status">{pending ? "Зарежда…" : text}</span>
    </>
  );
}

/**
 * "Зареди още" under a long list: the same page with more rows, told by the address. The list stays where it is on the
 * screen and grows downwards. It takes the place of the last address, so "back" does not go through every step,
 * and coming back from an opened row shows as many rows as before.
 */
export function LoadMore({ href, text, note }: { href: string; text: string; note: string }) {
  return (
    <div className="flex flex-col items-center gap-2 border-t border-line px-4 py-5">
      <Link href={href} replace scroll={false} prefetch={false} className={`${btn.primary} w-full sm:w-auto sm:min-w-64`}>
        <Label text={text} />
      </Link>
      <p className="text-sm text-ink-soft">{note}</p>
    </div>
  );
}
