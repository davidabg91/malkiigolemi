"use client";

import { CalendarClock, Check, Loader2, StickyNote } from "lucide-react";
import { useState, useTransition } from "react";
import { markSettledAction, saveAdminNote, setShipDay } from "@/actions/order-edit";
import { btn } from "@/components/ui";
import { addDays, lateBy, MAX_ADMIN_NOTE, MAX_DAYS_AHEAD, nextMonday, shipDayName, shipDue } from "@/lib/ship-day";

const NO_NET = "Няма връзка със сайта. Опитай отново.";
const H2 = "flex items-center gap-2 font-display text-lg font-semibold";

/** The day an order is to be sent on: near days with one press, any other from the calendar. */
export function ShipDay({ orderId, day, today, pickup, done }: { orderId: number; day: string | null; today: string; /** The customer comes for it. */ pickup: boolean; /** Put ready already: the day does not remind any more. */ done: boolean }) {
  const [changing, setChanging] = useState(false);
  const [other, setOther] = useState("");
  const [error, setError] = useState("");
  const [pending, run] = useTransition();
  const save = (value: string | null) => {
    setError("");
    run(async () => {
      const r = await setShipDay(orderId, value).catch(() => ({ ok: false as const, error: NO_NET }));
      if (!r.ok) return setError(r.error);
      setChanging(false);
      setOther("");
    });
  };
  const due = day && !done ? shipDue(day, today) : "later";
  // On a Sunday, tomorrow is that Monday already.
  const quick = [
    { label: "Днес", day: today },
    { label: "Утре", day: addDays(today, 1) },
    { label: "Понеделник", day: nextMonday(today) },
  ].filter((d, i, all) => all.findIndex((x) => x.day === d.day) === i);

  return (
    <section className="min-w-0">
      <h2 className={H2}>
        <CalendarClock className="h-5 w-5 shrink-0 text-forest" aria-hidden />
        {pickup ? "За кога да е готова" : "Кога да се изпрати"}
      </h2>
      {day && (
        <div className={`mt-2.5 rounded-2xl px-4 py-3 ${due === "late" ? "bg-tomato text-white" : due === "today" ? "bg-[#ffd9a6] text-[#5a2c00]" : "bg-[#cde5f6] text-[#0c3350]"}`}>
          <p className="text-lg font-bold leading-snug first-letter:uppercase">{shipDayName(day, today)}</p>
          {due === "late" && <p className="text-sm font-semibold">Закъснява {lateBy(day, today)}</p>}
        </div>
      )}
      {day && !changing ? (
        <div className="mt-2.5 flex flex-wrap gap-2">
          <button type="button" onClick={() => setChanging(true)} disabled={pending} className={btn.sm}>
            Смени датата
          </button>
          <button type="button" onClick={() => save(null)} disabled={pending} className={btn.sm}>
            {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            Махни я
          </button>
        </div>
      ) : (
        <>
          {!day && <p className="mt-1 text-sm text-ink-soft">Няма дата. Ако сте се разбрали с клиента за ден, избери го и сайтът ще напомни в „Поръчки“.</p>}
          <div className="mt-2.5 flex flex-wrap gap-2">
            {quick.map((d) => (
              <button key={d.label} type="button" onClick={() => save(d.day)} disabled={pending || d.day === day} className={`${btn.sm} h-11!`}>
                {d.label}
              </button>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <label htmlFor="ship-day" className="text-sm text-ink-soft">
              Друг ден
            </label>
            <input id="ship-day" type="date" value={other} min={today} max={addDays(today, MAX_DAYS_AHEAD)} onChange={(e) => setOther(e.target.value)} className="field h-11 w-auto min-w-40 flex-1 sm:flex-none" />
            <button type="button" onClick={() => save(other)} disabled={pending || !other} className={`${btn.smPrimary} h-11!`}>
              {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
              Запази
            </button>
            {day && (
              <button type="button" onClick={() => setChanging(false)} disabled={pending} className="min-h-11 px-2 text-sm font-semibold text-ink-soft underline underline-offset-2">
                Отказ
              </button>
            )}
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm font-medium text-tomato">
          {error}
        </p>
      )}
    </section>
  );
}

/** The shop's own note: never shown to the customer. Give it a `key` of the saved note, so that a new one is taken up. */
export function AdminNote({ orderId, note }: { orderId: number; note: string }) {
  const [was, setWas] = useState(note);
  const [text, setText] = useState(note);
  const [error, setError] = useState("");
  const [pending, run] = useTransition();
  const dirty = text.trim() !== was.trim();
  const save = () => {
    setError("");
    run(async () => {
      const r = await saveAdminNote(orderId, was, text).catch(() => ({ ok: false as const, error: NO_NET, now: undefined }));
      if (r.ok) return setWas(text.trim());
      if (r.now !== undefined) setWas(r.now);
      setError(r.error);
    });
  };
  return (
    <section className="min-w-0">
      <h2 className={H2}>
        <StickyNote className="h-5 w-5 shrink-0 text-forest" aria-hidden />
        <label htmlFor="admin-note">Бележка за нас</label>
      </h2>
      <p className="mt-1 text-sm text-ink-soft">Вижда се само в админа, също и в списъка. Клиентът не я вижда.</p>
      <textarea
        id="admin-note"
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={MAX_ADMIN_NOTE}
        rows={Math.min(8, Math.max(2, text.split("\n").length))}
        placeholder="Например: да се обадим преди изпращане"
        className={`field mt-2.5 h-auto! w-full py-2.5 leading-snug ${was ? "bg-[#fff6cf]!" : ""}`}
      />
      {(dirty || pending) && (
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={save} disabled={pending} className={`${btn.smPrimary} h-11!`}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
            {text.trim() ? "Запази бележката" : "Изтрий бележката"}
          </button>
          <button type="button" onClick={() => (setText(was), setError(""))} disabled={pending} className={`${btn.sm} h-11!`}>
            Отказ
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm font-medium text-tomato">
          {error}
        </p>
      )}
    </section>
  );
}

/** Says that the difference on an order paid by card is settled. Asks once more, as the reminder about it goes away. */
export function SettleButton({ orderId, side, amount, label, question }: { orderId: number; side: "refund" | "due"; amount: number; label: string; question: string }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const [pending, run] = useTransition();
  if (!asking)
    return (
      <button type="button" onClick={() => setAsking(true)} className={btn.smPrimary}>
        <Check className="h-4 w-4" aria-hidden />
        {label}
      </button>
    );
  return (
    <div className="w-full">
      <p className="font-semibold">{question}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            run(async () => {
              const r = await markSettledAction(orderId, side, amount).catch(() => ({ ok: false as const, error: NO_NET }));
              if (!r.ok) setError(r.error);
            })
          }
          className={btn.smPrimary}
        >
          {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          Да
        </button>
        <button type="button" disabled={pending} onClick={() => setAsking(false)} className={btn.sm}>
          Не още
        </button>
      </div>
      {error && !pending && (
        <p role="alert" className="mt-2 text-sm font-medium text-tomato">
          {error}
        </p>
      )}
    </div>
  );
}
