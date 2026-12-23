"use client";

import { Check, Loader2, X } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { setOrdersStatus } from "@/actions/admin";
import { ORDER_STATUS_LABELS } from "@/lib/site";

export const BULK_FORM = "bulk-orders";
const STATUSES = ["confirmed", "shipped", "delivered", "cancelled"] as const;

// Only the boxes on screen: the list is drawn as a table on a computer and as cards on a phone, one of them hidden.
const boxes = () => [...document.querySelectorAll<HTMLInputElement>(`input[form="${BULK_FORM}"][name="ids"]`)].filter((b) => b.offsetParent !== null);

/** Takes every tick off, the one for all the orders too; the listener below recounts, so the bar goes away. */
function untick() {
  for (const b of document.querySelectorAll<HTMLInputElement>(`input[form="${BULK_FORM}"][name="ids"], input[data-all-orders]`)) b.checked = false;
  document.dispatchEvent(new Event("change"));
}

/**
 * The bar at the bottom of the screen while orders are ticked: there it moves nothing under the finger. Row checkboxes live in the server-rendered table and join this form
 * through their `form` attribute, so the table itself stays a plain server component.
 */
export function BulkStatusBar() {
  const [state, action, pending] = useActionState(setOrdersStatus, undefined);
  const [count, setCount] = useState(0);

  useEffect(() => {
    const update = () => setCount(boxes().filter((b) => b.checked).length);
    document.addEventListener("change", update);
    update();
    return () => document.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (state?.ok) {
      toast.success(state.changed === 1 ? "1 поръчка е обновена" : `${state.changed} поръчки са обновени`);
      untick();
    } else if (state?.error) toast.error(state.error);
  }, [state]);

  return (
    <>
      {/* Room under the list, so the bar never covers its last order. */}
      {count > 0 && <div className="h-32 sm:h-20" aria-hidden />}
      <form
        id={BULK_FORM}
        action={action}
        onSubmit={(e) => {
          const status = new FormData(e.currentTarget).get("status");
          if (status === "cancelled" && !confirm(`Да откажа ли ${count} поръчки?`)) e.preventDefault();
        }}
        className={`fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-30 flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-ink px-4 py-3 text-cream shadow-lift lg:left-[17rem] ${count ? "flex" : "hidden"}`}
      >
        <span className="flex-1 text-sm font-semibold sm:flex-none" role="status">
          Избрани: {count}
        </span>
        <button type="button" onClick={untick} className="inline-flex h-10 items-center gap-1 rounded-full px-3 text-sm font-medium transition hover:bg-white/10 sm:order-last sm:ml-auto">
          <X className="h-4 w-4" aria-hidden />
          Махни избора
        </button>
        <div className="flex w-full gap-2 sm:w-auto">
          <label htmlFor="bulk-status" className="sr-only">
            Нов статус
          </label>
          <select id="bulk-status" name="status" required defaultValue="shipped" className="h-11 min-w-0 flex-1 rounded-full border-0 bg-cream px-4 text-sm font-medium text-ink">
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {ORDER_STATUS_LABELS[s]}
                {s === "delivered" ? " / Взета" : s === "shipped" ? " / Чака в магазина" : ""}
              </option>
            ))}
          </select>
          <button type="submit" disabled={pending} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-lime px-5 text-sm font-semibold text-ink transition hover:bg-lime-deep">
            {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
            Приложи
          </button>
        </div>
      </form>
    </>
  );
}

export function SelectAllOrders() {
  return (
    <input
      type="checkbox"
      data-all-orders
      aria-label="Избери всички поръчки на страницата"
      className="h-5 w-5 accent-[#2e2320]"
      onChange={(e) => {
        for (const b of boxes()) b.checked = e.target.checked;
        document.dispatchEvent(new Event("change"));
      }}
    />
  );
}
