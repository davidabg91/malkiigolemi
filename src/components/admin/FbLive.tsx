"use client";

import { AlertTriangle, CheckCircle2, Loader2, Moon, RotateCcw, Send, XCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { retryFbMessages, wakeFbBot } from "@/actions/facebook";
import { FB_LIVE_OVER, type FbLiveState, fbLiveText, type FbLiveTone } from "@/lib/fb-live-text";

/** The extension asks the site for work every 15 seconds; silent for longer than this, it is not there. */
const GONE_MS = 75_000;
/** The versions before 1.11.0 stop asking while they wait, for up to 15 minutes. */
const OLD_GONE_MS = 17 * 60_000;
/** A step with no news for this long is not going on any more (the window was closed, Chrome crashed). */
const STALE_MS = 3 * 60_000;

const clock = new Intl.DateTimeFormat("bg-BG", { timeZone: "Europe/Sofia", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const lasted = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s} сек` : s < 3600 ? `${Math.floor(s / 60)} мин ${s % 60} сек` : s < 86400 ? `${Math.floor(s / 3600)} ч ${Math.floor((s % 3600) / 60)} мин` : `${Math.floor(s / 86400)} дни`;
};
const people = (n: number) => (n === 1 ? "1 човек" : `${n} души`);

const LOOK: Record<FbLiveTone, { dot: string; text: string; Icon: typeof Loader2; spin?: boolean }> = {
  work: { dot: "bg-[#5fd38d]", text: "text-white", Icon: Loader2, spin: true },
  ok: { dot: "bg-[#5fd38d]", text: "text-[#9be8b8]", Icon: CheckCircle2 },
  warn: { dot: "bg-[#ffcf5c]", text: "text-[#ffdf94]", Icon: AlertTriangle },
  error: { dot: "bg-[#ff7a66]", text: "text-[#ffb0a3]", Icon: XCircle },
  rest: { dot: "bg-white/40", text: "text-white", Icon: Moon },
};

/** What to say in large letters: first what keeps the bot from working, then the step it is at. */
function headline(s: FbLiveState, now: number, latest: string): { text: string; more?: string; tone: FbLiveTone; since: number | null } {
  const last = s.events[0];
  if (s.paused) return { text: "Ботът е спрян.", more: "Натисни „Пусни бота“ горе, за да работи.", tone: "warn", since: null };
  // An older version asks less often and tells nothing: its silence says little.
  if (s.version !== latest && s.seenAt != null && now - s.seenAt < OLD_GONE_MS && !s.events.some((e) => e.code !== "go"))
    return { text: `Разширението е стара версия (${s.version ?? "неизвестна"}).`, more: `То работи, но не казва какво прави. Инсталирай ${latest} от раздел „Настройки“.`, tone: "warn", since: null };
  if (s.seenAt == null || now - s.seenAt > GONE_MS)
    return {
      text: s.seenAt == null ? "Ботът още не се е обадил." : "Ботът не отговаря.",
      more: `Chrome с разширението е затворен, компютърът спи или няма интернет.${s.waiting > 0 ? ` ${people(s.waiting)} ${s.waiting === 1 ? "чака" : "чакат"} съобщение и няма да го ${s.waiting === 1 ? "получи" : "получат"}, докато не отвориш Chrome на компютъра с бота.` : " Отвори Chrome на компютъра с бота."}`,
      tone: s.waiting > 0 ? "error" : "warn",
      since: s.seenAt,
    };
  // What keeps messages from going out stays true until something else happens with them, whatever else the bot does meanwhile.
  const writing = s.events.find((e) => e.code === "blocked" || e.code === "go" || e.code === "start" || e.code.startsWith("msg-"));
  if (writing?.code === "blocked" && s.waiting > 0) return { ...fbLiveText(writing.code, writing.data), since: writing.at };
  if (last && !FB_LIVE_OVER.has(last.code) && now - last.at < STALE_MS) return { ...fbLiveText(last.code, last.data), since: last.at };
  if (s.waiting > 0) return { text: `${people(s.waiting)} ${s.waiting === 1 ? "чака" : "чакат"} съобщение. Ботът ${s.waiting === 1 ? "го" : "ги"} поема до няколко секунди.`, tone: "work", since: null };
  return { text: "Ботът е на линия и няма работа.", more: last ? `Последно: ${fbLiveText(last.code, last.data).text}` : undefined, tone: "rest", since: null };
}

/**
 * Админ → От Facebook, „Какво прави ботът сега“: the step the bot is at, with the seconds it has taken, what went wrong,
 * and the steps before it. Asks the site every second while the bot works, every few seconds otherwise.
 */
export function FbLive({ initial, latest }: { initial: FbLiveState; latest: string }) {
  const router = useRouter();
  const [state, setState] = useState(initial);
  // The site's clock, carried on between two answers: this device's own may be wrong. Set after the first answer.
  const [now, setNow] = useState(initial.now);
  const skew = useRef(0);
  const [lost, setLost] = useState(false);
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const box = useRef<HTMLElement>(null);
  const [away, setAway] = useState(false);
  const before = useRef({ waiting: initial.waiting, failed: initial.failed });

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/fb-live", { cache: "no-store" });
      if (!response.ok) throw new Error();
      const next = (await response.json()) as FbLiveState;
      skew.current = next.now - Date.now();
      setState(next);
      setNow(next.now);
      setLost(false);
      // A message went out or failed: the lists on the page are read again too.
      if (next.waiting !== before.current.waiting || next.failed !== before.current.failed) {
        before.current = { waiting: next.waiting, failed: next.failed };
        router.refresh();
      }
    } catch {
      setLost(true);
    }
  }, [router]);

  const head = headline(state, now, latest);
  const busy = head.tone === "work" || state.waiting > 0;

  useEffect(() => {
    let stop = false;
    let timer = 0;
    const loop = async () => {
      if (document.visibilityState === "visible") await load();
      if (!stop) timer = window.setTimeout(loop, busy ? 1000 : 4000);
    };
    timer = window.setTimeout(loop, 300);
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [load, busy]);

  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now() + skew.current), 1000);
    return () => window.clearInterval(tick);
  }, []);

  // Down the page (in the list of posts) the same line stays in the corner.
  useEffect(() => {
    if (!box.current) return;
    const watch = new IntersectionObserver(([e]) => setAway(!e.isIntersecting));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);

  const go = (what: () => Promise<string>) => {
    setAsking(false);
    start(async () => {
      try {
        setNote(await what());
      } catch {
        setNote("Не се получи. Опитай пак.");
      }
      await load();
    });
  };

  const look = LOOK[head.tone];
  const old = state.version != null && state.version !== latest;

  return (
    <>
      <section ref={box} id="bot-live" aria-label="Какво прави ботът сега" className="mb-6 scroll-mt-28 overflow-hidden rounded-card bg-[#1c2526] text-white shadow-soft">
        <div className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm text-white/70">
            <h2 className="inline-flex items-center gap-2 font-semibold">
              <span className={`h-2.5 w-2.5 rounded-full ${look.dot} ${head.tone === "work" ? "animate-pulse" : ""}`} aria-hidden />
              Какво прави ботът сега
            </h2>
            <span className="tabular-nums">{lost ? "няма връзка със сайта, опитвам пак" : state.seenAt ? `обади се преди ${lasted(now - state.seenAt)}` : "няма връзка с бота"}</span>
          </div>

          <div className="mt-3 flex items-start gap-3" role="status">
            <look.Icon className={`mt-1 h-6 w-6 shrink-0 ${look.text} ${look.spin ? "animate-spin" : ""}`} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className={`break-words font-display text-xl font-semibold leading-snug ${look.text}`}>{head.text}</p>
              {head.more && <p className="mt-1 break-words text-[0.95rem] text-white/80">{head.more}</p>}
              {head.since != null && (head.tone === "work" || head.tone === "warn" || head.tone === "error") && <p className="mt-1 text-sm tabular-nums text-white/60" aria-hidden>от {lasted(now - head.since)}</p>}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
            <span className="rounded-full bg-white/10 px-3 py-1.5">
              Чакат съобщение: <b className="tabular-nums">{state.waiting}</b>
            </span>
            <span className={`rounded-full px-3 py-1.5 ${state.failed > 0 ? "bg-[#ff7a66]/25" : "bg-white/10"}`}>
              Неуспешни: <b className="tabular-nums">{state.failed}</b>
            </span>
            {state.waiting > 0 && !state.paused && (
              <button
                type="button"
                disabled={pending}
                onClick={() => go(async () => (await wakeFbBot(), "Ботът получи знак да пише веднага."))}
                className="inline-flex min-h-10 items-center gap-2 rounded-full bg-white px-4 font-semibold text-[#1c2526] transition hover:bg-white/85 disabled:opacity-60"
              >
                <Send className="h-4 w-4" aria-hidden />
                Пиши сега
              </button>
            )}
            {state.again > 0 && !asking && (
              <button
                type="button"
                disabled={pending}
                onClick={() => setAsking(true)}
                className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/40 px-4 font-semibold transition hover:border-white disabled:opacity-60"
              >
                <RotateCcw className="h-4 w-4" aria-hidden />
                Опитай пак с неуспешните
              </button>
            )}
          </div>
          {asking && (
            <div className="mt-3 rounded-2xl bg-white/10 p-4 text-sm">
              <p className="font-semibold">Ботът да пише пак на {people(state.again)}?</p>
              <p className="mt-1 text-white/80">Изпратено съобщение не може да се върне. Ако вече си писал на някого сам, отвори поръчката му и я отбележи като взета, преди да продължиш.{state.failed > state.again && ` За останалите ${state.failed - state.again} не е сигурно дали не са го получили, затова на тях не пише пак: провери в чата.`}</p>
              <p className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    go(async () => {
                      const n = await retryFbMessages();
                      return n > 0 ? `Ботът ще пише пак на ${people(n)}.` : "Няма на кого да се пише пак.";
                    })
                  }
                  className="inline-flex min-h-10 items-center rounded-full bg-white px-5 font-semibold text-[#1c2526] hover:bg-white/85"
                >
                  Да, пиши им пак
                </button>
                <button type="button" onClick={() => setAsking(false)} className="inline-flex min-h-10 items-center rounded-full border border-white/40 px-5 font-semibold hover:border-white">
                  Отказ
                </button>
              </p>
            </div>
          )}
          {note && (
            <p className="mt-3 text-sm text-white/80" role="status">
              {note}
            </p>
          )}
          {old && (
            <p className="mt-3 rounded-2xl bg-[#ffcf5c]/20 px-4 py-3 text-sm text-[#ffdf94]">
              Разширението в Chrome е версия {state.version}, а новата е {latest}. Само новата пише веднага и показва тук всяка стъпка.{" "}
              <Link href="/admin/facebook?tab=settings#razshirenie" className="font-semibold underline">
                Изтегли я и я инсталирай
              </Link>
            </p>
          )}
        </div>

        {state.events.length > 0 && (
          <ol aria-label="Последни стъпки" className="max-h-64 overflow-y-auto border-t border-white/10 bg-black/25 px-5 py-3 text-sm sm:px-6">
            {state.events.map((e) => {
              const line = fbLiveText(e.code, e.data);
              return (
                <li key={e.id} className="flex gap-3 py-1">
                  <time dateTime={new Date(e.at).toISOString()} className="shrink-0 tabular-nums text-white/50">
                    {clock.format(e.at)}
                  </time>
                  <span className={`min-w-0 break-words ${line.tone === "work" ? "text-white/80" : LOOK[line.tone].text}`}>
                    {line.text}
                    {line.more && <span className="text-white/50"> ({line.more})</span>}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {away && (busy || head.tone === "error") && (
        <a
          href="#bot-live"
          className="fixed left-3 right-3 top-3 z-30 mx-auto flex max-w-lg items-center gap-3 rounded-2xl bg-[#1c2526] px-4 py-3 text-sm font-medium text-white shadow-soft ring-1 ring-white/20"
        >
          <look.Icon className={`h-5 w-5 shrink-0 ${look.text} ${look.spin ? "animate-spin" : ""}`} aria-hidden />
          <span className={`min-w-0 flex-1 truncate ${look.text}`}>{head.text}</span>
          {state.waiting > 0 && <span className="shrink-0 tabular-nums text-white/70">чакат {state.waiting}</span>}
        </a>
      )}
    </>
  );
}
