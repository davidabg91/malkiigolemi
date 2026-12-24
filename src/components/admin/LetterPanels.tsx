"use client";

import { ArrowDown, ArrowUp, Check, Loader2, MailX, Power, RefreshCw, Replace, Save, Search, Send, Trash2, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { letterCandidates, saveLetterPicks, saveLetterRules, saveLetterSubject, sendTrialLetter, setLetterEnabled, unsubscribeByHand, type LetterCandidate } from "@/actions/letter";
import { btn } from "@/components/ui";
import { formatPrice } from "@/lib/format";
import { LETTER_PER_DAY_LIMITS, LETTER_SUBJECT_LENGTH, type LetterAudience } from "@/lib/letter-plan";
import { optimizedImage } from "@/lib/optimized-image";

const failed = () => toast.error("Не се запази. Провери връзката и опитай пак.");
const spin = <Loader2 className="h-5 w-5 animate-spin" aria-hidden />;

/** The main switch. Switching on asks first, because a letter that has gone out cannot be taken back. */
export function LetterPower({ enabled, when, people, ready }: { enabled: boolean; when: string; people: string; ready: boolean }) {
  const [pending, start] = useTransition();
  const press = () => {
    if (!enabled && !confirm(`Да включа ли седмичното писмо?\n\nПървото тръгва само на ${when} до ${people}, после всеки вторник.\n\nПратено писмо не може да се върне. Преди това го виж и си прати пробно.`)) return;
    start(async () => {
      await setLetterEnabled(!enabled)
        .then(() => void toast.success(enabled ? "Писмото е спряно" : "Писмото е включено"))
        .catch(failed);
    });
  };
  return (
    <button type="button" onClick={press} disabled={pending || (!enabled && !ready)} className={`${enabled ? btn.ghost : btn.primary} w-full sm:w-auto`}>
      {pending ? spin : <Power className="h-5 w-5" aria-hidden />}
      {enabled ? "Спри писмото" : "Включи писмото"}
    </button>
  );
}

/** The subject: written by itself until the admin types one, for the next letter only. */
export function LetterSubject({ own, automatic }: { own: string; automatic: string }) {
  const [value, setValue] = useState(own);
  const [pending, start] = useTransition();
  const save = (subject: string) =>
    start(async () => {
      setValue(subject);
      await saveLetterSubject(subject)
        .then(() => void toast.success(subject ? "Темата е запазена за следващото писмо" : "Темата пак се пише сама"))
        .catch(failed);
    });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(value.trim());
      }}
    >
      <label htmlFor="letter-subject" className="block font-semibold">
        Друга тема
      </label>
      <p id="letter-subject-hint" className="mt-0.5 text-sm text-ink-soft">
        По желание. Празно: темата се пише сама и се сменя всяка седмица.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <input
          id="letter-subject"
          aria-describedby="letter-subject-hint"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          maxLength={LETTER_SUBJECT_LENGTH}
          placeholder={automatic}
          autoComplete="off"
          className="field min-w-0 flex-[1_1_16rem]"
        />
        <button type="submit" disabled={pending || value.trim() === own} className={btn.ghost}>
          {pending ? spin : <Save className="h-5 w-5" aria-hidden />}
          Запази
        </button>
        {own && (
          <button type="button" disabled={pending} onClick={() => save("")} className={btn.ghost}>
            Пиши я сама
          </button>
        )}
      </div>
    </form>
  );
}

export function TrialLetter({ to }: { to: string }) {
  const [pending, start] = useTransition();
  const [said, setSaid] = useState<{ to?: string; error?: string }>();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const address = String(new FormData(e.currentTarget).get("to") ?? "");
        start(async () => setSaid(await sendTrialLetter(address).catch(() => ({ error: "Не се изпрати. Провери връзката и опитай пак." }))));
      }}
    >
      <label htmlFor="letter-trial" className="block font-semibold">
        Пробно писмо
      </label>
      <p className="mt-0.5 text-sm text-ink-soft">Идва само на този адрес, точно както ще го получат клиентите. Не влиза в статистиката.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <input id="letter-trial" name="to" type="email" required defaultValue={to} className="field min-w-0 flex-[1_1_16rem]" />
        <button type="submit" disabled={pending} className={btn.ghost}>
          {pending ? spin : <Send className="h-5 w-5" aria-hidden />}
          Изпрати пробно
        </button>
      </div>
      {said?.to && (
        <p role="status" className="mt-2 flex items-start gap-1.5 text-sm font-medium text-forest">
          <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> Изпратено на {said.to}. Ако не го виждаш до няколко минути, погледни в „Спам“ и „Промоции“.
        </p>
      )}
      {said?.error && (
        <p role="alert" className="mt-2 text-sm font-medium text-tomato">
          {said.error}
        </p>
      )}
    </form>
  );
}

function Thumb({ image }: { image: string | null }) {
  return (
    <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-sand">
      {/* eslint-disable-next-line @next/next/no-img-element -- resized by optimizedImage */}
      {image && <img {...optimizedImage(image, 96)} alt="" loading="lazy" className="h-full w-full object-cover" />}
    </span>
  );
}

function Price({ p }: { p: LetterCandidate }) {
  return (
    <span className="flex flex-wrap items-baseline gap-x-2 text-sm">
      <span className={`font-bold tabular-nums ${p.oldPrice ? "text-tomato" : ""}`}>
        {p.from && "от "}
        {formatPrice(p.price)}
      </span>
      {p.oldPrice && (
        <>
          <span className="tabular-nums text-ink-soft line-through">{formatPrice(p.oldPrice)}</span>
          <span className="font-semibold text-tomato">−{p.percent}%</span>
        </>
      )}
    </span>
  );
}

const tool = "grid h-11 min-w-11 place-items-center rounded-xl text-ink-soft transition hover:bg-sand hover:text-ink disabled:opacity-30";

/** One half of the next letter: its products in their order, each to be moved, exchanged or taken out. */
export function LetterProducts({ half, list, byHand, size, children }: { half: "promo" | "fresh"; list: LetterCandidate[]; byHand: boolean; size: number; children?: ReactNode }) {
  const [pending, start] = useTransition();
  const [picking, setPicking] = useState<number | null>(null);
  const ids = list.map((p) => p.id);
  const save = (next: number[] | null, out?: number) =>
    start(async () => {
      await saveLetterPicks(half, next, out).catch(failed);
    });
  const swap = (i: number, j: number) => {
    const next = [...ids];
    [next[i], next[j]] = [next[j], next[i]];
    save(next);
  };
  return (
    <div aria-busy={pending}>
      <ol className={`divide-y divide-line transition-opacity ${pending ? "opacity-50" : ""}`}>
        {list.map((p, i) => (
          <li key={p.id} className="px-4 py-3 sm:flex sm:items-center sm:gap-3 sm:px-5 xl:block min-[1800px]:flex">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span className="w-5 shrink-0 text-center text-sm font-semibold tabular-nums text-ink-soft">{i + 1}</span>
              <Thumb image={p.image} />
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 font-medium leading-snug">{p.name}</p>
                <Price p={p} />
              </div>
            </div>
            <div className="mt-1 flex justify-end gap-1 sm:mt-0 xl:mt-1">
              <button type="button" className={tool} disabled={pending || i === 0} onClick={() => swap(i, i - 1)} aria-label={`Премести нагоре: ${p.name}`} title="Нагоре">
                <ArrowUp className="h-5 w-5" aria-hidden />
              </button>
              <button type="button" className={tool} disabled={pending || i === list.length - 1} onClick={() => swap(i, i + 1)} aria-label={`Премести надолу: ${p.name}`} title="Надолу">
                <ArrowDown className="h-5 w-5" aria-hidden />
              </button>
              <button type="button" className={`${tool} flex! items-center gap-1.5 px-3 text-sm font-semibold`} disabled={pending} onClick={() => setPicking(i)}>
                <Replace className="h-4 w-4" aria-hidden /> Смени
              </button>
              <button type="button" className={tool} disabled={pending} onClick={() => save(ids.filter((id) => id !== p.id), p.id)} aria-label={`Махни от писмото: ${p.name}`} title="Махни">
                <Trash2 className="h-5 w-5" aria-hidden />
              </button>
            </div>
          </li>
        ))}
      </ol>
      {list.length === 0 && <p className="px-5 py-6 text-center text-sm text-ink-soft">Няма подходящи продукти.</p>}
      {children}
      <div className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-3 sm:px-5">
        <p className="min-w-0 flex-[1_1_14rem] text-sm text-ink-soft">{byHand ? "Подредено от теб. След това писмо пак се избира само." : "Избрани са автоматично. Каквото промениш, важи за следващото писмо."}</p>
        {list.length < size && (
          <button type="button" className={btn.sm} disabled={pending} onClick={() => setPicking(list.length)}>
            Добави продукт
          </button>
        )}
        {byHand && (
          <button type="button" className={btn.sm} disabled={pending} onClick={() => save(null)}>
            <RefreshCw className="h-4 w-4" aria-hidden /> Избери автоматично
          </button>
        )}
      </div>
      {picking !== null && (
        <Picker
          half={half}
          taken={ids}
          onClose={() => setPicking(null)}
          onPick={(id) => {
            const next = [...ids];
            const [old] = next.splice(picking, 1, id);
            setPicking(null);
            save(next, old);
          }}
        />
      )}
    </div>
  );
}

/** Which product takes the place: the ones that can are listed at once, and typing narrows them down. */
function Picker({ half, taken, onPick, onClose }: { half: "promo" | "fresh"; taken: number[]; onPick: (id: number) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState("");
  const [list, setList] = useState<LetterCandidate[] | null>(null);
  useEffect(() => dialog.current?.showModal(), []);
  useEffect(() => {
    let stale = false;
    const t = setTimeout(
      () =>
        letterCandidates(half, q)
          .then((found) => !stale && setList(found))
          .catch(() => !stale && setList([])),
      q ? 250 : 0,
    );
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [half, q]);
  const shown = list?.filter((p) => !taken.includes(p.id));
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
      aria-labelledby="letter-picker"
      className="m-0 h-dvh max-h-none w-full max-w-none flex-col bg-paper p-0 text-ink open:flex backdrop:bg-ink/60 sm:m-auto sm:h-[80dvh] sm:max-w-xl sm:rounded-3xl"
    >
      <div className="flex items-center justify-between gap-3 px-4 pt-4 sm:px-6">
        <h2 id="letter-picker" className="font-display text-lg font-semibold">
          {half === "promo" ? "Избери намален продукт" : "Избери продукт"}
        </h2>
        <button type="button" onClick={() => dialog.current?.close()} aria-label="Затвори" className="-mr-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-sand hover:text-ink">
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
      <div className="relative px-4 py-3 sm:px-6">
        <Search className="pointer-events-none absolute left-8 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-ink-soft sm:left-10" aria-hidden />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Търси по име…" aria-label="Търси продукт" className="field pl-11 text-base" />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-6 sm:px-4">
        {!shown ? (
          <p className="grid place-items-center py-10 text-ink-soft">
            <Loader2 className="h-6 w-6 animate-spin" aria-label="Зареждане" />
          </p>
        ) : shown.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink-soft">
            {half === "promo" ? "Няма друг намален продукт. Пусни промоция от „Промоции“ или сложи стара цена на продукта." : "Няма такъв продукт в продажба."}
          </p>
        ) : (
          <ul>
            {shown.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => onPick(p.id)} className="flex w-full items-center gap-3 rounded-2xl p-2 text-left transition hover:bg-sand">
                  <Thumb image={p.image} />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 font-medium leading-snug">{p.name}</span>
                    <Price p={p} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </dialog>
  );
}

/** Whom it goes to and how many a day. */
export function LetterRules({ audience, perDay, all, kept }: { audience: LetterAudience; perDay: number; all: number; kept: number }) {
  const [pending, start] = useTransition();
  const [who, setWho] = useState(audience);
  const [error, setError] = useState<string>();
  const options = [
    { id: "kept", label: `Без отказаните и неплатените (${kept})`, hint: "По-сигурно: само хора, които имат поръчка, която не е отказана и не чака плащане." },
    { id: "all", label: `Всички, които са поръчвали (${all})`, hint: "И неплатените, и отказаните поръчки. По-рисково: законът пуска реклама без изрично съгласие само до хора, които наистина са купили." },
  ] as const;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const day = Number(new FormData(e.currentTarget).get("perDay"));
        start(async () => {
          const said = await saveLetterRules({ audience: who, perDay: day }).catch(() => ({ error: "Не се запази. Опитай пак." }));
          setError(said.error);
          if (!said.error) toast.success("Запазено");
        });
      }}
    >
      <fieldset>
        <legend className="font-semibold">До кого</legend>
        <div className="mt-2 space-y-2">
          {options.map((o) => (
            <label key={o.id} className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition ${who === o.id ? "border-forest bg-lime/40" : "border-line hover:bg-sand/50"}`}>
              <input type="radio" name="audience" value={o.id} checked={who === o.id} onChange={() => setWho(o.id)} className="mt-1 h-4 w-4 shrink-0 accent-[#2e2320]" />
              <span>
                <span className="block font-semibold">{o.label}</span>
                <span className="block text-sm text-ink-soft">{o.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <label htmlFor="letter-per-day" className="mt-5 block font-semibold">
        Най-много писма на ден
      </label>
      <p id="letter-per-day-hint" className="mt-0.5 text-sm text-ink-soft">
        Безплатният план на Brevo е 300 на ден заедно с писмата за поръчките, затова 200 оставя място за тях. Останалите хора получават писмото на следващите дни. Вдигни числото само ако си с платен план.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <input id="letter-per-day" aria-describedby="letter-per-day-hint" name="perDay" type="number" inputMode="numeric" min={LETTER_PER_DAY_LIMITS[0]} max={LETTER_PER_DAY_LIMITS[1]} required defaultValue={perDay} className="field w-32" />
        <button type="submit" disabled={pending} className={btn.ghost}>
          {pending ? spin : <Save className="h-5 w-5" aria-hidden />}
          Запази
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm font-medium text-tomato">
          {error}
        </p>
      )}
    </form>
  );
}

/** For a customer who called or wrote that they want no more letters. */
export function LetterOptOut() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const email = String(new FormData(form).get("email") ?? "");
        start(async () => {
          const said = await unsubscribeByHand(email).catch(() => ({ error: "Не се запази. Опитай пак." }));
          setError(said.error);
          if (said.error) return;
          form.reset();
          toast.success("Отписан завинаги от седмичното писмо");
        });
      }}
    >
      <label htmlFor="letter-out" className="block font-semibold">
        Отпиши клиент
      </label>
      <p className="mt-0.5 text-sm text-ink-soft">Ако някой ти каже, че не иска писмото. Отписаният не се връща в списъка, дори с нова поръчка. Писмата за самите поръчки продължават.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <input id="letter-out" name="email" type="email" required placeholder="имейл на клиента" autoComplete="off" className="field min-w-0 flex-[1_1_16rem]" />
        <button type="submit" disabled={pending} className={btn.ghost}>
          {pending ? spin : <MailX className="h-5 w-5" aria-hidden />}
          Отпиши
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm font-medium text-tomato">
          {error}
        </p>
      )}
    </form>
  );
}
