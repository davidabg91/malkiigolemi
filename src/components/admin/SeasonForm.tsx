"use client";

import { Check, Loader2, Save } from "lucide-react";
import { useState, useTransition } from "react";
import { saveSeason, type SeasonFormState } from "@/actions/season";
import { btn } from "@/components/ui";
import { daysLeftLabel, dayLabel, type SeasonSettings } from "@/lib/season";

const PARTS = [
  { key: "snow", label: "Падащ сняг", hint: "Лек сняг върху страниците. Не вали в количката и при плащане." },
  { key: "lights", label: "Гирлянда с лампички", hint: "Виси от горната тъмна лента и обикаля панелите на началната страница." },
  { key: "caps", label: "Снежни шапки", hint: "Натрупал сняг върху бутоните на категориите, продуктите и панелите на началната страница." },
  { key: "hat", label: "Коледна шапка на логото", hint: "Червена шапка върху първата буква на логото, горе и в края на страницата." },
  { key: "banner", label: "Коледен банер", hint: "Най-горе на началната страница." },
] as const;

/** A switch: the knob slides right and the track turns dark when on. */
const track =
  "relative h-7 w-12 shrink-0 rounded-full bg-line transition peer-checked:bg-forest peer-focus-visible:ring-2 peer-focus-visible:ring-forest peer-focus-visible:ring-offset-2 after:absolute after:left-0.5 after:top-0.5 after:h-6 after:w-6 after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:after:translate-x-5";

/** Админ → Коледа: the decoration's switches, its last day, the order-by day and the banner's link. */
export function SeasonForm({ initial, today, links }: { initial: SeasonSettings; today: string; links: { href: string; label: string }[] }) {
  const [state, setState] = useState<SeasonFormState>();
  const [pending, startSave] = useTransition();
  const [enabled, setEnabled] = useState(initial.enabled);
  const [orderBy, setOrderBy] = useState(initial.orderBy);
  const err = state?.fieldErrors ?? {};
  const left = orderBy ? daysLeftLabel(orderBy, today) : null;

  return (
    // Sent by hand, not as a form action: React empties a form after its action, and the switches
    // would jump back to what they showed when the page was opened.
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startSave(async () => setState(await saveSeason(undefined, data)));
      }}
    >
      <label className="flex cursor-pointer items-center gap-4 px-5 py-5">
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-semibold">Коледна украса</span>
          <span className="block text-sm text-ink-soft">Главният ключ. Изключен: магазинът изглежда както през останалата част от годината.</span>
        </span>
        <input type="checkbox" name="enabled" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="peer sr-only" />
        <span className={track} aria-hidden />
      </label>

      {/* The parts stay in the form while the main switch is off, so their choices are not lost. */}
      <ul className={`divide-y divide-line border-t border-line transition-opacity ${enabled ? "" : "opacity-50"}`}>
        {PARTS.map((p) => (
          <li key={p.key}>
            <label className="flex cursor-pointer items-center gap-4 px-5 py-4 transition hover:bg-sand/50">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{p.label}</span>
                <span className="block text-sm text-ink-soft">{p.hint}</span>
              </span>
              <input type="checkbox" name={p.key} defaultChecked={initial[p.key]} className="peer sr-only" />
              <span className={track} aria-hidden />
            </label>
          </li>
        ))}
      </ul>

      <div className="grid gap-5 border-t border-line p-5 sm:grid-cols-2">
        <div>
          <label htmlFor="season-orderBy" className="mb-1.5 block text-sm font-medium">
            Последен ден за поръчка преди Коледа
          </label>
          <input id="season-orderBy" name="orderBy" type="date" value={orderBy} onChange={(e) => setOrderBy(e.target.value)} aria-invalid={Boolean(err.orderBy)} className="field" />
          {err.orderBy ? (
            <p className="mt-1.5 text-sm font-medium text-tomato">{err.orderBy}</p>
          ) : orderBy && left ? (
            <p className="mt-1.5 text-sm text-ink-soft">
              Горе на сайта и в банера: „поръчай до {dayLabel(orderBy)}“ ({left}). След този ден надписът изчезва сам.
            </p>
          ) : orderBy ? (
            <p className="mt-1.5 text-sm text-ink-soft">Този ден вече мина: надписът не се показва.</p>
          ) : (
            <p className="mt-1.5 text-sm text-ink-soft">Празно: магазинът не обещава ден. Попълни го, когато знаеш докога куриерите доставят за Коледа.</p>
          )}
        </div>
        <div>
          <label htmlFor="season-until" className="mb-1.5 block text-sm font-medium">
            Украсата стои до (включително)
          </label>
          <input id="season-until" name="until" type="date" defaultValue={initial.until} required aria-invalid={Boolean(err.until)} className="field" />
          {err.until ? <p className="mt-1.5 text-sm font-medium text-tomato">{err.until}</p> : <p className="mt-1.5 text-sm text-ink-soft">След този ден украсата се маха сама, без да пипаш нищо.</p>}
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="season-bannerLink" className="mb-1.5 block text-sm font-medium">
            Банерът води към
          </label>
          <select id="season-bannerLink" name="bannerLink" defaultValue={initial.bannerLink} aria-invalid={Boolean(err.bannerLink)} className="field">
            {links.map((l) => (
              <option key={l.href} value={l.href}>
                {l.label}
              </option>
            ))}
          </select>
          {err.bannerLink ? (
            <p className="mt-1.5 text-sm font-medium text-tomato">{err.bannerLink}</p>
          ) : (
            <p className="mt-1.5 text-sm text-ink-soft">Страницата, която се отваря от бутона на коледния банер.</p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4 border-t border-line p-5">
        <button type="submit" disabled={pending} className={btn.primary}>
          {pending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Save className="h-5 w-5" aria-hidden />}
          Запази
        </button>
        {state?.ok && !pending && (
          <p role="status" className="inline-flex items-center gap-2 text-sm font-semibold text-forest">
            <Check className="h-4 w-4" aria-hidden />
            Запазено. Магазинът вече е с новите настройки.
          </p>
        )}
        {state?.error && !pending && (
          <p role="alert" className="text-sm font-medium text-tomato">
            {state.error}
          </p>
        )}
      </div>
    </form>
  );
}
