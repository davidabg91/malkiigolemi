"use client";

import { Infinity as NoLimit, Loader2, Package, X } from "lucide-react";
import { useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { saveCounts } from "@/actions/admin";
import { ChoiceMark } from "@/components/product/ColorTag";
import { btn } from "@/components/ui";
import { countsOf, isCounted, isSoldOut, leftOf, parseCount, type Counted } from "@/lib/on-hand";
import { CountField } from "./CountField";

type Props = { product: Counted & { id: number; name: string }; /** On the product's page the button stands among the admin's others. */ bar?: boolean };

/** What the button says: the pieces left, „Изчерпано“, or that the product is not counted. */
function summary(p: Counted): { text: string; tone: "out" | "low" | "ok" | "none" } {
  if (!isCounted(p)) return { text: "Не се брои", tone: "none" };
  if (isSoldOut(p)) return { text: "Изчерпано", tone: "out" };
  const counts = countsOf(p);
  const out = counts.filter((c) => c.count === 0).length;
  const total = leftOf(p);
  const gone = `${out} ${out === 1 ? "изчерпан" : "изчерпани"}`;
  // With a choice where only some are counted there is no sum to show, only what ran out.
  if (total === null) return out > 0 ? { text: gone, tone: "low" } : { text: "Част се броят", tone: "ok" };
  return out > 0 ? { text: `${total} бр. · ${gone}`, tone: "low" } : { text: `${total} бр.`, tone: "ok" };
}

const tones = {
  out: "bg-tomato/10 text-tomato",
  low: "bg-sun/40 text-ink",
  ok: "bg-emerald-100 text-emerald-900",
  none: "bg-sand text-ink-soft",
};

/** „Наличност“: how many pieces the site may still sell, to look at and to change in two taps, also from a phone. */
export function StockButton({ product, bar = false }: Props) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  // Filled when the window is opened, from what the page shows then; null while it is closed.
  const [rows, setRows] = useState<{ color: string | null; was: number | null; text: string }[] | null>(null);
  const [pending, start] = useTransition();
  const { text, tone } = summary(product);
  const names = countsOf(product).flatMap((c) => c.color ?? []);

  const open = () => {
    setRows(countsOf(product).map((c) => ({ color: c.color, was: c.count, text: c.count === null ? "" : String(c.count) })));
    dialog.current?.showModal();
  };
  const save = () =>
    start(async () => {
      if (!rows) return;
      const result = await saveCounts(product.id, rows.map((r) => ({ color: r.color, was: r.was, now: parseCount(r.text) }))).catch(() => ({ ok: false as const, error: "Връзката прекъсна. Опитай пак." }));
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const total = result.left.reduce((sum, l) => sum + (l.count ?? 0), 0);
      toast.success(result.left.every((l) => l.count === null) ? "Записано. Продава се без ограничение." : result.soldOut ? "Записано. В сайта е „Изчерпано“." : result.left.some((l) => l.count === null) ? "Записано." : `Записано. Налични: ${total} бр.`);
      dialog.current?.close();
    });

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-haspopup="dialog"
        aria-label={`Наличност: ${text}. ${product.name}`}
        title="Наличност за сайта"
        className={
          bar
            ? "inline-flex items-center gap-1.5 rounded-full border border-forest/30 bg-paper px-3 py-1.5 text-xs font-semibold text-forest shadow-soft transition hover:bg-forest hover:text-white"
            : `inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-left text-sm font-semibold tabular-nums transition hover:brightness-95 ${tones[tone]}`
        }
      >
        {tone === "none" ? <NoLimit className="h-4 w-4 shrink-0" aria-hidden /> : <Package className="h-4 w-4 shrink-0" aria-hidden />}
        {bar ? `Наличност: ${text.toLocaleLowerCase("bg")}` : text}
      </button>

      <dialog
        ref={dialog}
        aria-labelledby={title}
        onClose={() => setRows(null)}
        onClick={(e) => e.target === e.currentTarget && !pending && dialog.current?.close()}
        className="mx-auto mb-0 mt-auto w-full max-w-none rounded-t-3xl bg-paper p-0 text-left text-ink shadow-lift backdrop:bg-ink/50 sm:m-auto sm:max-w-md sm:rounded-3xl"
      >
        {rows && (
          // Not a <form>: on the product's page the button may stand inside one.
          <div className="flex max-h-[85dvh] flex-col">
            <div className="flex items-start justify-between gap-3 px-5 pt-5">
              <div className="min-w-0">
                <h2 id={title} className="font-display text-xl font-semibold">
                  Наличност за сайта
                </h2>
                <p className="mt-0.5 line-clamp-2 text-sm text-ink-soft">{product.name}</p>
              </div>
              <button type="button" onClick={() => dialog.current?.close()} disabled={pending} aria-label="Затвори" className="-mr-2 -mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-sand hover:text-ink">
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
              <ul className="divide-y divide-line">
                {rows.map((r, i) => (
                  <li key={r.color ?? ""} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2.5">
                    <span className="flex min-w-0 flex-1 items-center gap-2.5 font-medium">
                      {r.color !== null && <ChoiceMark name={r.color} of={names} className="h-5 w-5" plate="h-9 w-9" />}
                      <span className="min-w-0 [overflow-wrap:anywhere]">{r.color ?? "Налични"}</span>
                    </span>
                    <CountField value={r.text} onChange={(text) => setRows((list) => list && list.map((x, j) => (j === i ? { ...x, text } : x)))} of={r.color ?? product.name} />
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-sm text-ink-soft">
                Всяка поръчка от сайта намалява бройката. На 0 излиза „Изчерпано“ и не може да се поръча. Празно = продава се без ограничение. Поръчките от Facebook не я пипат.
              </p>
            </div>
            <div className="flex gap-2 border-t border-line px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4">
              <button type="button" onClick={save} disabled={pending} className={`${btn.primary} flex-1`}>
                {pending && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
                Запази
              </button>
              <button type="button" onClick={() => dialog.current?.close()} disabled={pending} className={btn.ghost}>
                Отказ
              </button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
