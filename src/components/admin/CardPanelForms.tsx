"use client";

import { CreditCard, Loader2, Wallet } from "lucide-react";
import { useActionState } from "react";
import { turnPanelOn, turnWalletsOn } from "@/actions/card-panel";
import { btn } from "@/components/ui";

const problem = (id: string, text: string) => (
  <p id={id} role="alert" className="mt-2 text-sm font-medium text-tomato">
    {text}
  </p>
);

/** Stripe's publishable key, once: it brings the card form from Stripe's page into the shop. */
export function PanelKeyForm() {
  const [state, action, pending] = useActionState(turnPanelOn, null);
  return (
    <form action={action} className="mt-4 max-w-xl">
      <label htmlFor="panel-key" className="block text-sm font-medium">
        Публичен ключ от Stripe
      </label>
      <input
        id="panel-key"
        name="key"
        required
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        placeholder="pk_live_…"
        aria-invalid={state ? true : undefined}
        aria-describedby={state ? "panel-key-error" : undefined}
        className="field mt-2"
      />
      {state && problem("panel-key-error", state.error)}
      <button type="submit" disabled={pending} className={`${btn.primary} mt-3 w-full sm:w-auto`}>
        {pending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <CreditCard className="h-5 w-5" aria-hidden />}
        Включи плащането в сайта
      </button>
    </form>
  );
}

export function WalletsButton() {
  const [state, action, pending] = useActionState(turnWalletsOn, null);
  return (
    <form action={action} className="mt-3">
      <button type="submit" disabled={pending} className={`${btn.primary} w-full px-4! sm:w-auto`}>
        {pending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Wallet className="h-5 w-5" aria-hidden />}
        Включи Apple и Google Pay
      </button>
      {state && problem("wallets-error", state.error)}
    </form>
  );
}
