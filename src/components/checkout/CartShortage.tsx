"use client";

import { PackageX } from "lucide-react";
import { leftOf, shortText } from "@/lib/on-hand";
import { lineName } from "@/lib/product-colors";
import { isShort, lineKey, useCart } from "@/lib/store";

/**
 * At the checkout: what in the cart cannot be ordered as it stands, because it ran out meanwhile, and one button that
 * takes out what is gone and leaves of the rest as much as there is. Nothing when everything is there.
 */
export function CartShortage({ onFixed, className = "" }: { onFixed?: () => void; className?: string }) {
  const items = useCart((s) => s.items);
  const fit = useCart((s) => s.fit);
  const short = items.filter(isShort).map((i) => ({ key: lineKey(i), name: lineName(i.name, i.chosenColor), left: leftOf(i, i.chosenColor) ?? 0 }));
  if (short.length === 0) return null;
  return (
    <div role="alert" className={`rounded-2xl bg-tomato/10 px-4 py-3 text-sm ${className}`}>
      <p className="flex items-center gap-2 font-semibold text-tomato">
        <PackageX className="h-5 w-5 shrink-0" aria-hidden />
        Няма достатъчно наличност
      </p>
      <ul className="mt-1.5 space-y-1">
        {short.map((s) => (
          <li key={s.key} className="[overflow-wrap:anywhere]">
            {s.name}: <strong className="whitespace-nowrap">{shortText(s.left).toLocaleLowerCase("bg")}</strong>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => {
          fit();
          onFixed?.();
        }}
        className="mt-3 inline-flex min-h-11 items-center rounded-full bg-ink px-5 font-semibold text-cream transition hover:brightness-125 active:scale-95"
      >
        {short.every((s) => s.left === 0) ? "Махни изчерпаното" : "Остави колкото има"}
      </button>
    </div>
  );
}
