"use client";

import { Loader2, Tag } from "lucide-react";
import { useActionState } from "react";
import { takeFbStatedPrices } from "@/actions/facebook";
import { btn } from "@/components/ui";

const posts = (n: number) => `${n} ${n === 1 ? "пост" : "поста"}`;

/**
 * Админ → От Facebook, "Постове": the prices written in the text of `waiting` posts without a product from the
 * site, taken at once (the script would take them on its next run), with their open orders updated.
 */
export function FbStatedPricesButton({ waiting }: { waiting: number }) {
  const [state, action, pending] = useActionState(takeFbStatedPrices, undefined);

  if (state?.ok && !pending) {
    return (
      <p role="status" className="mt-3 rounded-2xl bg-[#cdebd3] px-4 py-3 text-sm font-semibold text-[#0f3d26]">
        Взети са цените на {posts(state.posts ?? 0)}.{state.lines ? ` Обновени редове в отворени поръчки: ${state.lines}.` : ""}
        {state.ordered ? ` Нови коментари в поръчки: ${state.ordered}.` : ""}
      </p>
    );
  }
  return (
    <form action={action} className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl bg-sun/25 px-4 py-3">
      <p className="min-w-0 flex-1 text-sm">
        В текста на {posts(waiting)} без продукт от сайта има цена, която още не е взета. Скриптът ще я вземе при следващото пускане, или я вземи сега.
      </p>
      <button type="submit" disabled={pending} className={btn.smPrimary}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Tag className="h-4 w-4" aria-hidden />}
        Вземи цените от постовете
      </button>
    </form>
  );
}
