"use client";

import type { StripeEmbeddedCheckout } from "@stripe/stripe-js";
import { loadStripe } from "@stripe/stripe-js/pure";
import { CreditCard, Loader2, Lock } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { openPanel, payOrder, panelFailed } from "@/actions/payment";
import { btn } from "@/components/ui";
import { formatPrice } from "@/lib/format";

/** Stripe allows one panel at a time, so the next one waits until the one before is opened and closed. */
let turn: Promise<void> = Promise.resolve();

/** Stripe's script that never comes (a blocker, a bad connection) must not leave the customer waiting. */
const LOAD_SECONDS = 20;
const inTime = <T,>(work: Promise<T>) =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Stripe did not load in time")), LOAD_SECONDS * 1000);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });

/**
 * Paying by card without leaving the shop: Stripe's own form, in a panel on the page of the unpaid order. Nothing of
 * Stripe is loaded before the panel is opened. `auto`: straight from the checkout, where the customer has just chosen
 * the card. When the panel cannot open, Stripe's page takes the payment.
 */
export function CardPanel({ number, total, stripeKey, auto }: { number: string; total: number; stripeKey: string; auto: boolean }) {
  const [open, setOpen] = useState(auto);
  const [state, setState] = useState<"loading" | "ready" | "done" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  const place = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    let gone = false;
    let panel: StripeEmbeddedCheckout | undefined;
    let making: Promise<StripeEmbeddedCheckout> | undefined;
    // A whole new page and not a step inside the app: the order is read afresh, and the panel is gone for good.
    const leave = (to: string) => {
      setState("done");
      window.location.replace(to);
    };
    const show = async () => {
      if (gone) return;
      try {
        const [answer, stripe] = await inTime(Promise.all([openPanel(number), loadStripe(stripeKey, { locale: "bg" })]));
        if (gone) return;
        if ("url" in answer) return leave(answer.url);
        if ("settled" in answer) return leave(`/porachka/${encodeURIComponent(number)}?plashtane=uspeshno`);
        if ("error" in answer || !stripe) throw new Error("No panel");
        making = stripe.createEmbeddedCheckoutPage({
          fetchClientSecret: async () => answer.clientSecret,
          onComplete: () => leave(`/porachka/${encodeURIComponent(number)}?plashtane=uspeshno`),
        });
        panel = await inTime(making);
        if (gone || !place.current) return panel.destroy();
        panel.mount(place.current);
        setState("ready");
        // Straight from the checkout the fields are what the customer came for; not if they have begun to look around.
        if (auto && window.scrollY < 40) place.current.parentElement?.scrollIntoView({ behavior: "smooth", block: "start" });
      } catch (e) {
        // One that comes after all would stand in the way of the next.
        if (!panel) making?.then((late) => late.destroy()).catch(() => {});
        if (gone) return;
        console.error("Card panel not opened", e);
        setState("failed");
        panelFailed(number).catch(() => {});
      }
    };
    turn = turn.then(show);
    return () => {
      gone = true;
      panel?.destroy();
      setState("loading");
    };
  }, [open, attempt, number, stripeKey, auto]);

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={`${btn.primary} h-14! w-full max-w-md text-[1.05rem]`}>
        <CreditCard className="h-5 w-5" aria-hidden />
        Плати с карта {formatPrice(total)}
      </button>
    );
  }

  const onStripesPage = payOrder.bind(null, number);
  return (
    <div>
      {state === "failed" ? (
        <div role="alert" className="rounded-2xl bg-[#fff1ea] p-4 text-[#5a1d08]">
          <p className="font-semibold">Полетата за картата не се заредиха.</p>
          <p className="mt-1 text-sm">Плати на защитената страница на Stripe или опитай пак тук.</p>
          <form action={onStripesPage} className="mt-4">
            <button type="submit" className={`${btn.primary} h-14! w-full max-w-md px-3! text-[1.05rem]`}>
              <CreditCard className="h-5 w-5" aria-hidden />
              Плати с карта {formatPrice(total)}
            </button>
          </form>
          <button
            type="button"
            onClick={() => {
              setState("loading");
              setAttempt(attempt + 1);
            }}
            className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-2"
          >
            Опитай пак тук
          </button>
        </div>
      ) : (
        <>
          <div className="relative -mx-3 min-h-96 scroll-mt-52 overflow-hidden rounded-2xl border border-line bg-white sm:mx-0" aria-busy={state !== "ready"}>
            {state !== "ready" && (
              <p role="status" className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-white px-6 text-center text-sm text-ink-soft">
                <Loader2 className="h-7 w-7 animate-spin text-ink" aria-hidden />
                {state === "done" ? "Готово, зареждаме поръчката…" : "Зареждаме полетата за картата…"}
              </p>
            )}
            {/* Stripe draws here; React leaves the inside alone. */}
            <div ref={place} />
          </div>
          <p className="mt-3 flex items-start gap-2 text-sm text-ink-soft">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>Данните на картата отиват направо в Stripe. Ние не ги виждаме и не ги пазим.</span>
          </p>
          <form action={onStripesPage}>
            <button type="submit" className="inline-flex min-h-11 items-center text-left text-sm text-ink-soft underline underline-offset-2 hover:text-ink">
              Не се отваря? Плати на страницата на Stripe
            </button>
          </form>
        </>
      )}
    </div>
  );
}
