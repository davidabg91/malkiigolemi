import { CircleCheck, ExternalLink } from "lucide-react";
import { turnPanelOff } from "@/actions/card-panel";
import { panelKey } from "@/lib/card-panel";
import { stripeConfigured } from "@/lib/stripe";
import { walletsReady } from "@/lib/wallet-domain";
import { Panel } from "./bits";
import { PanelKeyForm, WalletsButton } from "./CardPanelForms";

/** Админ → Плащания: whether customers pay by card in the shop itself or on Stripe's page, and what is left to do for it. */
export async function CardPanelSetup() {
  if (!stripeConfigured()) return null;
  const on = (await panelKey()) !== null;
  const wallets = on ? await walletsReady() : null;
  return (
    <Panel className="mt-4 p-5">
      <h2 className="flex items-center gap-2 font-semibold">
        {on && <CircleCheck className="h-5 w-5 shrink-0 text-[#1c8436]" aria-hidden />}
        {on ? "Клиентите плащат с карта в самия сайт" : "Плащане с карта в самия сайт"}
      </h2>
      {on ? (
        <>
          {wallets === false && (
            <div className="mt-3 rounded-2xl bg-sun/30 p-4">
              <p className="text-sm">Остава една стъпка: Stripe да разреши Apple Pay и Google Pay на адреса на сайта. Дотогава там се плаща само с карта.</p>
              <WalletsButton />
            </div>
          )}
          {wallets && <p className="mt-1 text-sm text-ink-soft">Apple Pay и Google Pay също са разрешени там.</p>}
          {wallets === null && <p className="mt-1 text-sm text-ink-soft">Дали са включени Apple Pay и Google Pay, сега не може да се провери.</p>}
          <form action={turnPanelOff}>
            <button type="submit" className="mt-1 inline-flex min-h-11 items-center text-sm text-ink-soft underline underline-offset-2 hover:text-ink">
              Върни плащането на страницата на Stripe
            </button>
          </form>
        </>
      ) : (
        <>
          <p className="mt-1 max-w-xl text-sm text-ink-soft">
            Сега при поръчка с карта клиентът отива на страницата на Stripe. С публичния ключ полетата за картата излизат в нашия сайт.
          </p>
          <a href="https://dashboard.stripe.com/apikeys" target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold underline underline-offset-2">
            <ExternalLink className="h-4 w-4" aria-hidden />
            Вземи го от Stripe, пише „Publishable key“
          </a>
          <PanelKeyForm />
        </>
      )}
    </Panel>
  );
}
