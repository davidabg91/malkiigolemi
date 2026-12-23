"use client";

import { Loader2, Undo2 } from "lucide-react";
import { useActionState, useState } from "react";
import { separateOrderAction } from "@/actions/order-changes";
import { btn } from "@/components/ui";

/** Takes an order that was put into this one out again. Asks first, saying what the two will be (`becomes`). */
export function SeparateButton({ mainId, otherId, becomes }: { mainId: number; otherId: number; becomes: string[] }) {
  const [asking, setAsking] = useState(false);
  const [state, action, pending] = useActionState(separateOrderAction.bind(null, mainId, otherId), undefined);
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className={btn.sm}>
        <Undo2 className="h-4 w-4" aria-hidden />
        Раздели обратно
      </button>
    );
  }
  return (
    <form action={action} className="w-full rounded-2xl bg-sand p-4">
      <p className="text-base font-semibold">Да ги разделя ли обратно?</p>
      <ul className="mt-2 space-y-1.5">
        {becomes.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <p className="mt-2 text-ink-soft">Плащанията не се пипат и нищо не се отказва.</p>
      <div className="mt-3 grid gap-2 sm:flex">
        <button type="submit" disabled={pending} className={btn.primary}>
          {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          Да, раздели ги
        </button>
        <button type="button" onClick={() => setAsking(false)} disabled={pending} className={btn.ghost}>
          Не, остават заедно
        </button>
      </div>
      {state?.error && !pending && (
        <p role="alert" className="mt-2 font-medium text-tomato">
          {state.error}
        </p>
      )}
    </form>
  );
}
