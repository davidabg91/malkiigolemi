"use client";

import { Gift } from "lucide-react";
import { useSyncExternalStore } from "react";
import { daysLeftLabel, sofiaDay } from "@/lib/season";

const never = () => () => {};

/**
 * The top bar's Christmas line: the last day to order, and how many days are left. The count comes from
 * the visitor's own clock, read in Bulgarian time, so it is right at midnight without the page being rebuilt.
 */
export function OrderByLine({ orderBy, label }: { orderBy: string; label: string }) {
  // Null on the server and during hydration: the count appears a moment after the day itself.
  const today = useSyncExternalStore<string | null>(never, sofiaDay, () => null);
  const left = today ? daysLeftLabel(orderBy, today) : undefined;
  if (left === null) return null;
  return (
    // A little smaller on a phone, where the whole line has to fit in 360 px.
    <p className="flex items-center gap-2 text-[0.75rem] sm:text-[0.8rem]">
      <Gift className="h-4 w-4 shrink-0" aria-hidden />
      <span className="whitespace-nowrap">
        <span className="sm:hidden">За Коледа поръчай до {label}</span>
        <span className="hidden sm:inline">За доставка преди Коледа поръчай до {label}</span>
        {left && <span className="text-cream/75"> · {left}</span>}
      </span>
    </p>
  );
}
