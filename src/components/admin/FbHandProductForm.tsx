"use client";

import { Loader2, PencilLine } from "lucide-react";
import { useActionState, useId } from "react";
import { saveFbHandProduct } from "@/actions/facebook";
import { btn } from "@/components/ui";
import { variantLines } from "@/lib/fb-parse";

const euros = (cents: number | null) => (cents == null ? "" : (cents / 100).toFixed(2).replace(".", ","));

/**
 * The product of a Facebook post without one from the site, typed in by hand (Админ → От Facebook, "Постове",
 * and the post's own page): name (the post's title until changed), price per piece (may wait) and the variants a
 * comment can choose from. Saving it updates the post's lines in open orders and adds the clear comments.
 */
export function FbHandProductForm({
  postId,
  name,
  price,
  options,
  optionPrices,
}: {
  postId: number;
  name: string;
  price: number | null;
  options: string[];
  optionPrices: (number | null)[];
}) {
  const [state, action, pending] = useActionState(saveFbHandProduct.bind(null, postId), undefined);
  const id = useId();
  const error = (field: string) =>
    state?.fieldErrors?.[field] && (
      <p role="alert" className="mt-1 text-xs font-medium text-tomato">
        {state.fieldErrors[field]}
      </p>
    );

  return (
    <form action={action} className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
        <div>
          <label htmlFor={`${id}-name`} className="mb-1 block text-sm font-medium">
            Име на продукта
          </label>
          <input id={`${id}-name`} name="name" defaultValue={name} required maxLength={120} autoComplete="off" className="field" aria-invalid={Boolean(state?.fieldErrors?.name)} />
          {error("name")}
        </div>
        <div>
          <label htmlFor={`${id}-price`} className="mb-1 block text-sm font-medium">
            Цена за брой, €
          </label>
          <input
            id={`${id}-price`}
            name="price"
            defaultValue={euros(price)}
            inputMode="decimal"
            placeholder="12,50"
            autoComplete="off"
            className="field"
            aria-invalid={Boolean(state?.fieldErrors?.price)}
          />
          {error("price")}
        </div>
      </div>
      <div>
        <label htmlFor={`${id}-options`} className="mb-1 block text-sm font-medium">
          Варианти <span className="font-normal text-ink-soft">(по желание)</span>
        </label>
        <textarea
          id={`${id}-options`}
          name="options"
          defaultValue={variantLines(options, optionPrices)}
          rows={Math.max(2, Math.min(6, options.length + 1))}
          placeholder={"напр.\n120 × 160 см — 5 €\n150 × 220 см — 7 €"}
          className="field h-auto py-2 leading-relaxed"
          aria-invalid={Boolean(state?.fieldErrors?.options)}
        />
        {error("options")}
        <p className="mt-1 text-xs text-ink-soft">
          Един на ред, ако постът предлага няколко неща; цена след тире, ако е различна от горната. Тогава коментарът влиза сам, когато казва кое („1 бр 120/160“, „1 кутия бонбони“). Без варианти влиза всеки коментар с ясна бройка.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={btn.smPrimary}>
          {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <PencilLine className="h-4 w-4" aria-hidden />}
          Запази
        </button>
        {state?.ok && !pending && (
          <p role="status" className="text-sm font-semibold text-forest">
            Запазено.
            {state.updated ? ` Обновени редове в отворени поръчки: ${state.updated}.` : ""}
            {state.ordered ? ` ${state.ordered} ${state.ordered === 1 ? "нов коментар влезе" : "нови коментара влязоха"} в поръчки.` : ""}
          </p>
        )}
        {state?.error && !state.fieldErrors && (
          <p role="alert" className="text-sm font-medium text-tomato">
            {state.error}
          </p>
        )}
      </div>
      <p className="text-xs text-ink-soft">
        Без наличност в сайта. Редовете от този пост в отворените поръчки взимат новото име и цена; поръчките, отбелязани „Готова за взимане“, остават както са. Празна цена значи, че още не е въведена (0 € в поръчката).
      </p>
    </form>
  );
}
