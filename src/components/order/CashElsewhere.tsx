"use client";

import { Banknote, ChevronDown, Loader2, RotateCw, Truck } from "lucide-react";
import { useEffect, useId, useState, useTransition } from "react";
import { type CashAnswer, type CashChoice, orderWithCash, quoteCashDelivery } from "@/actions/payment";
import { CourierOfficePicker } from "@/components/checkout/CourierOfficePicker";
import { btn } from "@/components/ui";
import type { CourierId, CourierOffice } from "@/lib/couriers";
import { formatPrice } from "@/lib/format";
import { STORE } from "@/lib/site";

const WAYS = [
  { id: "office", label: "До офис" },
  { id: "address", label: "До адрес" },
  { id: "store", label: "От магазина" },
] as const;

/**
 * On the page of an unpaid card order: the customer takes another courier or place and pays on receiving it. From a
 * locker (`fromBox`) this is the only way to pay without a card, as only prepaid parcels go there. The new sum is
 * always on the button before anything is changed.
 */
export function CashElsewhere({ number, fromBox, shippingNow, now }: { number: string; fromBox: boolean; shippingNow: number; now: { courier: CourierId | null; city: string; address: string } }) {
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [delivery, setDelivery] = useState<CashChoice["delivery"]>("office");
  const [courier, setCourier] = useState<CourierId>(now.courier && now.courier !== "boxnow" ? now.courier : "econt");
  const [city, setCity] = useState(now.city);
  const [address, setAddress] = useState(now.address);
  const [office, setOffice] = useState<CourierOffice | null>(null);
  const [answer, setAnswer] = useState<(CashAnswer & { key: string }) | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [pending, start] = useTransition();

  const pickup = delivery === "store";
  const chosen = pickup || (delivery === "office" ? office?.courier === courier : city.trim().length > 1 && address.trim().length > 2);
  const choice: CashChoice = {
    delivery,
    courier: pickup ? null : courier,
    officeCode: delivery === "office" ? (office?.code ?? null) : null,
    city: city.trim(),
    address: delivery === "address" ? address.trim() : "",
  };
  // The street does not change the price; the rest does.
  const key = chosen ? [delivery, choice.courier, choice.officeCode, delivery === "address" ? choice.city : ""].join("|") : "";
  const current = answer && answer.key === key ? answer : null;
  const { shipping, total } = current ?? {};
  const known = shipping != null && total != null;

  useEffect(() => {
    if (!open || !key) return;
    let stale = false;
    // A moment's wait, so that typing a settlement does not ask for every letter.
    const timer = setTimeout(() => {
      quoteCashDelivery(number, choice)
        .catch((): CashAnswer => ({ error: "Цената на доставката не се зареди. Опитай пак." }))
        .then((a) => {
          if (!stale) setAnswer({ ...a, key });
        });
    }, 400);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key carries everything the price depends on
  }, [open, key, attempt, number]);

  const order = () =>
    start(async () => {
      if (shipping == null) return;
      const a = await orderWithCash(number, choice, shipping).catch((e: unknown): CashAnswer => {
        // The way Next leaves for the finished order: not a failure. The thanks stand at the top of the page.
        if (e instanceof Error && String((e as { digest?: unknown }).digest).startsWith("NEXT_REDIRECT")) {
          window.scrollTo({ top: 0 });
          throw e;
        }
        return { shipping, total, error: "Няма връзка. Опитай пак." };
      });
      // A refused place keeps the sum, so that the button stays for another try.
      if (a) setAnswer({ shipping, total, ...a, key });
    });

  const errors: Record<string, string> = current?.field && current.error ? { [current.field]: current.error } : {};

  return (
    <div>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={formId} className={`${btn.ghost} w-full max-w-md px-3!`}>
        {fromBox ? <Banknote className="h-5 w-5" aria-hidden /> : <Truck className="h-5 w-5" aria-hidden />}
        {fromBox ? "Плати при доставка" : "Смени куриера"}
        <ChevronDown className={`h-4 w-4 transition ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {!open && <p className="mt-2 max-w-md text-sm text-ink-soft">{fromBox ? "С друг куриер, до офис или адрес, или от нашия магазин." : "Друг офис, адрес или магазина ни, с плащане при получаване."}</p>}

      {open && (
        <div id={formId} className="mt-5">
          <h3 className="font-bold">Къде искаш да я получиш?</h3>
          {fromBox && <p className="mt-1 text-sm text-ink-soft">В автомат се оставят само платени пратки, затова за плащане при получаване избери друго място.</p>}
          <div className="mt-3 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Начин на получаване">
            {WAYS.map((w) => (
              <button
                key={w.id}
                type="button"
                role="radio"
                aria-checked={delivery === w.id}
                onClick={() => setDelivery(w.id)}
                className={`min-h-11 rounded-2xl border-2 px-2 py-2 text-sm font-semibold transition ${delivery === w.id ? "border-forest bg-lime/25" : "border-line hover:border-ink/30"}`}
              >
                {w.label}
              </button>
            ))}
          </div>

          <div className="mt-4">
            {pickup ? (
              <p className="rounded-2xl bg-sand/60 px-4 py-3 text-sm">
                Взимаш я от {STORE.address}, {STORE.city}, и плащаш там. Ще ти пишем, когато е готова.
              </p>
            ) : (
              <CourierOfficePicker
                idPrefix="cash-elsewhere-"
                delivery={delivery}
                courier={courier}
                onCourierChange={setCourier}
                city={city}
                onCityChange={setCity}
                selectedOffice={office}
                onOfficeChange={setOffice}
                address={address}
                onAddressChange={setAddress}
                errors={errors}
                narrow
              />
            )}
          </div>

          <div className="mt-4 rounded-2xl bg-sand/60 px-4 py-3.5" aria-live="polite">
            {!key ? (
              <p className="text-sm text-ink-soft">{delivery === "office" ? "Избери офис, за да видиш сумата." : "Попълни адреса, за да видиш сумата."}</p>
            ) : known ? (
              <>
                <p className="flex justify-between gap-3 text-sm">
                  <span className="text-ink-soft">Доставка</span>
                  <span>{shipping === 0 ? "Безплатно" : formatPrice(shipping)}</span>
                </p>
                <p className="mt-1 flex justify-between gap-3 font-bold">
                  <span>{pickup ? "Плащаш в магазина" : "Плащаш на куриера"}</span>
                  <span>{formatPrice(total)}</span>
                </p>
                {shippingNow === 0 && shipping > 0 && <p className="mt-2 text-sm text-ink-soft">Безплатната доставка е само при плащане с карта в сайта.</p>}
              </>
            ) : current ? (
              <button type="button" onClick={() => { setAnswer(null); setAttempt(attempt + 1); }} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold underline underline-offset-2">
                <RotateCw className="h-4 w-4" aria-hidden />
                Провери сумата отново
              </button>
            ) : (
              <p className="flex items-center gap-2 text-sm text-ink-soft">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                Смятаме доставката…
              </p>
            )}
          </div>
          {current?.error && !(current.field && !pickup) && (
            <p role="alert" className="mt-3 text-sm font-medium text-tomato">
              {current.error}
            </p>
          )}

          <button type="button" onClick={order} disabled={!known || pending} className={`${btn.primary} mt-4 h-14! w-full max-w-md px-3!`}>
            {pending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Banknote className="h-5 w-5" aria-hidden />}
            {pickup ? "Поръчай от магазина" : "Поръчай с наложен платеж"}
          </button>
        </div>
      )}
    </div>
  );
}
