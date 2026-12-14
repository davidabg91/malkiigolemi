"use client";

import { Loader2, PackageCheck, Plus, X } from "lucide-react";
import { useState } from "react";
import { useKeptForm } from "@/lib/kept-form";
import { saveFbOrders } from "@/actions/facebook";
import { btn } from "@/components/ui";
import type { FbPeriod } from "@/lib/fb-since";

type Row = { id: number; from: string; to: string };
const nextId = (rows: Row[]) => rows.reduce((max, r) => Math.max(max, r.id), -1) + 1;

/**
 * Админ → От Facebook: the days collecting covers and the wording of the message "Готова за взимане" sends to
 * the person's chat. Whether claims go into orders by themselves is switched in FbSwitches.
 */
export function FbOrdersForm({ message, postMessage, periods, skipWords }: { message: string; postMessage: string; periods: FbPeriod[]; skipWords: string[] }) {
  const [state, onSubmit, pending] = useKeptForm(saveFbOrders);
  // The days collecting covers, one row per period; an empty "to" is "from that day on".
  const [rows, setRows] = useState<Row[]>(() => periods.map((p, id) => ({ id, from: p.from, to: p.to ?? "" })));
  const change = (id: number, value: Partial<Row>) => setRows((all) => all.map((r) => (r.id === id ? { ...r, ...value } : r)));

  return (
    <form id="fb-orders" onSubmit={onSubmit} className="scroll-mt-24 rounded-card bg-paper p-5 shadow-soft sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
            <PackageCheck className="h-5 w-5 text-forest" aria-hidden />
            Една поръчка на човек
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-ink-soft">
            Всичко, което един човек поиска под различните постове, се събира в една негова поръчка за взимане от магазина. Тя се вижда в Поръчки, където може да се раздели и да се отбележи като готова за взимане.
          </p>
        </div>
      </div>

      <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-ink-soft">
        <li>Когато „Добавя заявките в поръчки сам“ е включено, сам се добавя коментар с ясна бройка под пост с избран продукт от сайта. Наличността се намалява веднага.</li>
        <li>При продукт с цветове или размери се добавя сам, когато коментарът казва кой („1 бр голяма“, „черен 2 бр“). Ако не казва, или казва два, чака теб.</li>
        <li>Останалите заявки чакат в „За проверка“.</li>
        <li>Поръчка, отбелязана „Готова за взимане“, не приема повече продукти: следващият коментар на човека отваря нова.</li>
      </ul>

      <fieldset className="mt-5">
        <legend className="mb-1.5 text-sm font-medium">Събирай от постове, публикувани</legend>
        <ul className="space-y-2">
          {rows.map((r, i) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2">
              <label htmlFor={`fb-from-${r.id}`} className="text-sm text-ink-soft">
                от
              </label>
              <input
                id={`fb-from-${r.id}`}
                type="date"
                name="from"
                value={r.from}
                max={r.to || undefined}
                onChange={(e) => change(r.id, { from: e.target.value })}
                className="field w-auto"
                aria-invalid={Boolean(state?.fieldErrors?.periods)}
              />
              <label htmlFor={`fb-to-${r.id}`} className="text-sm text-ink-soft">
                до
              </label>
              <input id={`fb-to-${r.id}`} type="date" name="to" value={r.to} min={r.from || undefined} onChange={(e) => change(r.id, { to: e.target.value })} className="field w-auto" />
              {!r.to && r.from && <span className="text-sm text-ink-soft">нататък</span>}
              <button
                type="button"
                onClick={() => setRows((all) => all.filter((x) => x.id !== r.id))}
                className="grid h-10 w-10 place-items-center rounded-full text-ink-soft transition hover:bg-sand hover:text-tomato"
                aria-label={`Махни период ${i + 1}`}
                title="Махни периода"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        {rows.length === 0 && <p className="text-sm font-medium">Няма избрани дати: събира от всички постове.</p>}
        <button type="button" onClick={() => setRows((all) => [...all, { id: nextId(all), from: "", to: "" }])} className={`${btn.sm} mt-2`}>
          <Plus className="h-4 w-4" aria-hidden />
          Добави период
        </button>
        {state?.fieldErrors?.periods && <p className="mt-1.5 text-sm font-medium text-tomato">{state.fieldErrors.periods}</p>}
        <p className="mt-1.5 max-w-2xl text-sm text-ink-soft">
          Постовете, публикувани извън тези дати, ботът подминава, когато обхожда групата. Двете дати се включват: за един ден сложи една и съща дата в „от“ и „до“. Празно „до“ значи от началната дата нататък. Без нито един
          период събира от всички постове. Пост, който отвориш сам и натиснеш „Вземи поръчките от този пост“, се взима винаги.
        </p>
        <p className="mt-1.5 max-w-2xl text-sm text-ink-soft">
          Пуснат на ръка, ботът подрежда групата по „Нови публикации“ и минава през всеки пост назад до първия ден на най-ранния период. Автоматичното събиране, понеже идва често, минава назад най-много 14 дни. Отваря
          само постовете с нови коментари: тези, под които Facebook показва същия брой коментари като при последното четене, подминава.
        </p>
      </fieldset>

      <div className="mt-5">
        <label htmlFor="fb-skip-words" className="mb-1.5 block text-sm font-medium">
          Думи, които не са поръчка
        </label>
        <input id="fb-skip-words" name="skipWords" defaultValue={skipWords.join(", ")} maxLength={600} className="field" placeholder="коледа, подарък" />
        <p className="mt-1.5 max-w-2xl text-sm text-ink-soft">
          За игри с подаръци: думата, която хората пишат, за да участват (например „Коледа“). Коментар с такава дума не става поръчка и не идва в „За проверка“. Няколко думи се разделят със запетая; няма значение дали са с
          главни или малки букви. Щом запазиш, вече събраните коментари с тази дума се махат от „За проверка“ и от поръчките, в които ботът ги е сложил сам. Добавените на ръка остават.
        </p>
      </div>

      <div className="mt-5">
        <label htmlFor="fb-pickup-message" className="mb-1.5 block text-sm font-medium">
          Съобщение при „Готова за взимане“
        </label>
        <textarea id="fb-pickup-message" name="message" defaultValue={message} rows={6} maxLength={1000} className="field h-auto py-3 leading-relaxed" />
        {state?.fieldErrors?.message && <p className="mt-1.5 text-sm font-medium text-tomato">{state.fieldErrors.message}</p>}
        <p className="mt-1.5 text-sm text-ink-soft">
          Вместо {"{име}"}, {"{продукти}"}, {"{сума}"}, {"{адрес}"} и {"{линк}"} се слагат името на човека, продуктите от поръчката, сумата, адресът на магазина и линкът към поръчката му. На този линк човекът вижда какво е поръчал
          и избира дали да я вземе от магазина, или да остави данни за доставка. Ако в текста няма {"{линк}"}, линкът се добавя накрая. Разширението го пише в чата на човека във Facebook от профила, с който си влязъл.
        </p>
      </div>

      <div className="mt-5">
        <label htmlFor="fb-post-message" className="mb-1.5 block text-sm font-medium">
          Съобщение, пуснато от пост („Пиши, че е за взимане“)
        </label>
        <textarea id="fb-post-message" name="postMessage" defaultValue={postMessage} rows={6} maxLength={1000} className="field h-auto py-3 leading-relaxed" aria-invalid={Boolean(state?.fieldErrors?.postMessage)} />
        {state?.fieldErrors?.postMessage && <p className="mt-1.5 text-sm font-medium text-tomato">{state.fieldErrors.postMessage}</p>}
        <p className="mt-1.5 text-sm text-ink-soft">
          Пише се на хората, когато натиснеш бутона при пост или при няколко отбелязани поста. На мястото на {"{продукти}"} под всеки продукт стои линкът към поста му в групата, а не към сайта. {"{име}"}, {"{сума}"} и{" "}
          {"{адрес}"} работят и тук; сумата е само за изброените продукти. Ако човекът чака и други продукти, ботът сам добавя, че те още се очакват.
        </p>
      </div>

      <div className="mt-4 flex items-center gap-3">
        <button type="submit" disabled={pending} className={btn.primary}>
          {pending && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
          Запази
        </button>
        {state?.ok && !pending && (
          <p role="status" className="text-sm font-semibold text-forest">
            Запазено
          </p>
        )}
      </div>
    </form>
  );
}
