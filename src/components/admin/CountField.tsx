"use client";

import { Check, Plus } from "lucide-react";
import { useState } from "react";
import { MAX_ON_HAND, parseCount } from "@/lib/on-hand";

const digits = (raw: string) => raw.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 5);

/**
 * How many pieces there are: a number to write, and „+“ for goods that have just come, so nobody has to add up
 * (3 + 20 = 23). `value` is what stands in the field; empty = not counted. While pieces are being added it already
 * holds the sum, so saving right away misses nothing.
 */
export function CountField({ value, onChange, of, id, describedBy }: { value: string; onChange: (value: string) => void; /** What is counted, for a screen reader. */ of: string; id?: string; describedBy?: string }) {
  const [adding, setAdding] = useState<{ base: number; more: string } | null>(null);
  const plus = "grid h-11 w-11 shrink-0 place-items-center rounded-full transition active:scale-95";

  if (adding) {
    const sum = Math.min(MAX_ON_HAND, adding.base + (parseCount(adding.more) ?? 0));
    return (
      <span className="inline-flex items-center gap-1.5 tabular-nums">
        <span className="font-semibold">{adding.base} +</span>
        <input
          autoFocus
          inputMode="numeric"
          enterKeyHint="done"
          value={adding.more}
          onChange={(e) => {
            const more = digits(e.target.value);
            setAdding({ ...adding, more });
            onChange(String(Math.min(MAX_ON_HAND, adding.base + (parseCount(more) ?? 0))));
          }}
          onKeyDown={(e) => {
            // Enter closes the sum; it must not save the whole product.
            if (e.key !== "Enter") return;
            e.preventDefault();
            setAdding(null);
          }}
          placeholder="още"
          aria-label={`Колко още бройки: ${of}`}
          className="field h-11 w-[4.5rem] px-2 text-center font-semibold"
        />
        <span className="whitespace-nowrap font-semibold" aria-live="polite">
          = {sum}
        </span>
        <button type="button" onClick={() => setAdding(null)} className={`${plus} bg-forest text-white hover:bg-forest-deep`} aria-label={`Готово: ${sum}`}>
          <Check className="h-5 w-5" aria-hidden />
        </button>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      <input
        id={id}
        inputMode="numeric"
        enterKeyHint="done"
        value={value}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => onChange(digits(e.target.value))}
        onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
        placeholder="—"
        aria-label={id ? undefined : `Налични бройки: ${of}`}
        aria-describedby={describedBy}
        className="field h-11 w-20 px-2 text-center font-semibold tabular-nums"
      />
      <span className="text-sm text-ink-soft">бр.</span>
      <button
        type="button"
        onClick={() => setAdding({ base: parseCount(value) ?? 0, more: "" })}
        className={`${plus} bg-sand hover:brightness-95`}
        aria-label={`Добави новодошли бройки: ${of}`}
        title="Добави новодошли бройки"
      >
        <Plus className="h-5 w-5" aria-hidden />
      </button>
    </span>
  );
}
