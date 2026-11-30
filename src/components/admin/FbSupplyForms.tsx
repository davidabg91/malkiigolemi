"use client";

import { Loader2, PackageCheck, ShoppingCart, Store, X } from "lucide-react";
import { useActionState, useId } from "react";
import { supplierOrderArrived, supplierOrderRemoved, supplyGoods } from "@/actions/facebook";

const small = "inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold transition disabled:opacity-60";

function Result({ state }: { state: { ok?: boolean; message?: string; error?: string } | undefined }) {
  if (state?.error)
    return (
      <p role="alert" className="mt-2 w-full text-sm font-medium text-tomato">
        {state.error}
      </p>
    );
  if (state?.ok && state.message)
    return (
      <p role="status" className="mt-2 w-full rounded-xl bg-[#cdebd3] px-3 py-2 text-sm font-medium text-[#0f3d26]">
        {state.message}
      </p>
    );
  return null;
}

/**
 * Админ → От Facebook, "Колко да се поръча", one product: "Поръчах" — this many were ordered from the supplier, the
 * waiting pieces (first asked first) are on their way and the count starts again; or "В магазина са" — they are on
 * the shelf already.
 */
export function FbSupplyForm({ goods, toOrder }: { goods: string; toOrder: number }) {
  const [state, action, pending] = useActionState(supplyGoods, undefined);
  const id = useId();
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="goods" value={goods} />
      <label htmlFor={id} className="sr-only">
        Брой
      </label>
      <input id={id} type="number" name="qty" min={1} max={9999} defaultValue={toOrder} className="field h-9 w-20 text-center" />
      <button type="submit" name="do" value="ordered" disabled={pending} className={`${small} bg-forest text-cream hover:opacity-90`} title="Поръчах ги от доставчика">
        {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ShoppingCart className="h-4 w-4" aria-hidden />}
        Поръчах
      </button>
      <button type="submit" name="do" value="inshop" disabled={pending} className={`${small} border border-line bg-paper text-ink hover:border-ink`} title="Вече са в магазина">
        <Store className="h-4 w-4" aria-hidden />В магазина са
      </button>
      <Result state={state} />
    </form>
  );
}

/** "На път", one supplier order: how many really came ("Пристигна"), or "Махни" for one that will not come. */
export function FbArrivalForm({ id, qty }: { id: number; qty: number }) {
  const [state, action, pending] = useActionState(supplierOrderArrived.bind(null, id), undefined);
  const field = useId();
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <label htmlFor={field} className="text-sm text-ink-soft">
        Пристигнаха
      </label>
      <input id={field} type="number" name="received" min={0} max={9999} defaultValue={qty} className="field h-9 w-20 text-center" />
      <span className="text-sm text-ink-soft">бр</span>
      <button type="submit" disabled={pending} className={`${small} bg-forest text-cream hover:opacity-90`}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <PackageCheck className="h-4 w-4" aria-hidden />}
        Пристигна
      </button>
      <button
        type="submit"
        formAction={supplierOrderRemoved.bind(null, id)}
        formNoValidate
        className={`${small} text-ink-soft hover:bg-sand hover:text-tomato`}
        title="Записано по грешка или няма да дойде: бройките пак чакат поръчка"
      >
        <X className="h-4 w-4" aria-hidden />
        Махни
      </button>
      <Result state={state} />
    </form>
  );
}
