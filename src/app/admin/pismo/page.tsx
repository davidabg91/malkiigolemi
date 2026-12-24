import { ChevronDown, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdminSkeleton, PageTitle, Panel } from "@/components/admin/bits";
import { StatTile } from "@/components/admin/charts";
import { LetterOptOut, LetterPower, LetterProducts, LetterRules, LetterSubject, TrialLetter } from "@/components/admin/LetterPanels";
import { MailPreview } from "@/components/admin/MailPreview";
import { requireAdmin } from "@/lib/auth";
import { dayAndTime, dayMonth, formatPrice } from "@/lib/format";
import { letterContent } from "@/lib/letter-mail";
import { LETTER_HOUR, LETTER_ORDER_DAYS } from "@/lib/letter-plan";
import { LETTER_SIZE, type LetterProduct } from "@/lib/letter-products";
import { letterRecipients, letterStats, nextLetter, refusedAddresses, type LetterStats } from "@/lib/letters";
import { mailConfigured } from "@/lib/mail";
import { site } from "@/lib/site";

export const metadata: Metadata = { title: "Седмично писмо" };

const people = (n: number) => `${n} ${n === 1 ? "човек" : "души"}`;
const share = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 1000) / 10}%`.replace(".", ",") : "0%");
const H2 = "font-display text-lg font-semibold";
/** The line that opens a folded part. */
const opener = "flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 font-semibold [&::-webkit-details-marker]:hidden";

/** What the picking needs of a product; the rest stays on the server. */
const brief = ({ id, name, image, price, oldPrice, percent, from }: LetterProduct) => ({ id, name, image, price, oldPrice, percent, from });

/** One Tuesday: whom it reached and what came of it. */
function Week({ s, now }: { s: LetterStats; now: Date }) {
  const total = s.sent + s.waiting + s.failed + s.unsure + s.skipped;
  const numbers: [string, string, string?][] = [
    ["Изпратени", String(s.sent)],
    ["Отворили връзка", String(s.clicked), share(s.clicked, s.sent)],
    ["Поръчки", String(s.orders), share(s.orders, s.sent)],
    ["Оборот", formatPrice(s.revenue)],
    ["Отписани", String(s.left), share(s.left, s.sent)],
    ["Неприети", String(s.failed)],
  ];
  return (
    <li className="px-4 py-4 sm:px-5">
      <p className="font-semibold">{dayMonth(s.day)}</p>
      <p className="text-sm text-ink-soft">{s.subject}</p>
      {!s.finished && (
        <p className="mt-2 rounded-xl bg-lime px-3 py-2 text-sm font-medium">
          Още се изпраща: {s.sent} от {total}.
          {s.problem && s.retryAt && ` Пощата спря, следващ опит ${dayAndTime(s.retryAt, now)}.`}
        </p>
      )}
      <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-3 sm:grid-cols-6">
        {numbers.map(([label, value, part]) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs text-ink-soft">{label}</dt>
            <dd className="font-bold tabular-nums">
              {value} {part && <span className="text-xs font-normal text-ink-soft">{part}</span>}
            </dd>
          </div>
        ))}
      </dl>
      {s.finished && s.skipped > 0 && <p className="mt-2 text-xs text-ink-soft">{people(s.skipped)} не го получиха: отписаха се междувременно или седмицата свърши. Които не са отписани, са първи за следващото.</p>}
      {s.unsure > 0 && <p className="mt-2 text-xs text-ink-soft">За {people(s.unsure)} не е ясно дали е стигнало, защото връзката с пощата прекъсна. Не го пращаме втори път.</p>}
    </li>
  );
}

function Results({ stats, refused, now }: { stats: LetterStats[]; refused: { email: string; error: string | null }[]; now: Date }) {
  const sum = (of: (s: LetterStats) => number) => stats.reduce((n, s) => n + of(s), 0);
  const sent = sum((s) => s.sent);
  const orders = sum((s) => s.orders);
  const revenue = sum((s) => s.revenue);
  return (
    <section aria-labelledby="letter-results">
      <h2 id="letter-results" className={`${H2} mb-3`}>
        Има ли ефект
      </h2>
      {stats.length === 0 ? (
        <Panel className="px-5 py-8 text-center text-ink-soft">Още няма изпратено писмо. След първия вторник тук ще видиш колко души са го получили, колко са отворили продукт и колко поръчки е донесло.</Panel>
      ) : (
        <>
          <ul className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <StatTile label="Пратено досега" value={`${stats.length} ${stats.length === 1 ? "път" : "пъти"}`} hint={`Общо ${sent} писма, ${sum((s) => s.failed)} неприети`} />
            <StatTile label="Отворили връзка" value={share(sum((s) => s.clicked), sent)} hint={`${sum((s) => s.clicked)} от ${sent} писма`} />
            <StatTile label="Поръчки от писмото" value={String(orders)} hint={orders ? `Оборот ${formatPrice(revenue)}` : "Още няма"} />
            <StatTile label="Отписали се" value={String(sum((s) => s.left))} hint={`${share(sum((s) => s.left), sent)} от писмата`} />
          </ul>
          <Panel className="mt-4 overflow-hidden">
            <ol className="divide-y divide-line">
              {stats.map((s) => (
                <Week key={s.id} s={s} now={now} />
              ))}
            </ol>
            <details className="group border-t border-line px-4 py-3 text-sm text-ink-soft sm:px-5">
              <summary className={`${opener} text-ink`}>
                Как се брои <ChevronDown className="h-5 w-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <p className="pb-2">
                Поръчка от писмото е поръчка със същия имейл до {LETTER_ORDER_DAYS} дни след като човекът е отворил връзка в него. Отказаните и неплатените не се броят, оборотът е без доставката. Който е видял писмото и после сам е влязъл в сайта, не се вижда тук, така че истинският ефект е малко по-голям.
              </p>
              <p className="pb-2">Не показваме колко души са отворили самото писмо: Gmail и iPhone го отварят вместо тях и числото лъже. Връзките са сигурният знак.</p>
            </details>
            {refused.length > 0 && (
              <details className="group border-t border-line px-4 py-3 text-sm sm:px-5">
                <summary className={opener}>
                  Адреси, които пощата не прие ({refused.length}) <ChevronDown className="h-5 w-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
                </summary>
                <ul className="space-y-1.5 pb-2">
                  {refused.map((r, i) => (
                    <li key={i} className="break-words">
                      {r.email} <span className="text-ink-soft">{r.error}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </Panel>
        </>
      )}
    </section>
  );
}

async function Letter() {
  const session = await requireAdmin();
  const now = new Date();
  const [{ day, settings, choice, content }, all, kept, stats, refused] = await Promise.all([nextLetter(now), letterRecipients("all"), letterRecipients("kept"), letterStats(), refusedAddresses()]);
  const to = settings.audience === "kept" ? kept : all;
  const count = to.list.length;
  const days = Math.ceil(count / settings.perDay);
  const mail = mailConfigured();
  const when = `вторник, ${dayMonth(day)}, в ${LETTER_HOUR}:00 ч.`;
  const going = stats.find((s) => !s.finished);
  const picks = settings.picks;
  const said = { gone: "вече не може да се купи", "not-reduced": "вече не е намален" };
  const results = <Results stats={stats} refused={refused} now={now} />;

  return (
    <>
      <PageTitle title="Седмично писмо" sub="Всеки вторник до хората, които са поръчвали: 5 промоции и 5 нови продукта. Прави се и се праща само." />
      <div className="space-y-8">
        <Panel className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 flex-[1_1_18rem]">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <span className={`h-2.5 w-2.5 rounded-full ${settings.enabled ? "bg-[#1f8a39]" : "bg-ink/25"}`} aria-hidden />
                {settings.enabled ? "Включено" : "Спряно. Нищо не се праща."}
              </p>
              <p className="mt-1.5 font-display text-xl font-semibold leading-snug">{settings.enabled ? `Следващото: ${when}` : `Ако го включиш сега: ${when}`}</p>
              <p className="mt-1 text-ink-soft">
                До {people(count)}
                {days > 1 && `, по ${settings.perDay} на ден за ${days} дни`}.{to.left > 0 && ` Отписани: ${to.left}.`}
                {to.broken > 0 && ` Сгрешени адреси: ${to.broken}.`}
              </p>
            </div>
            <LetterPower enabled={settings.enabled} when={when} people={people(count)} ready={mail && content !== null && count > 0} />
          </div>
          {going && (
            <p className="mt-4 rounded-2xl bg-lime px-4 py-3 text-sm font-medium">
              Писмото от {dayMonth(going.day)} още се изпраща: {going.sent} готови, {going.waiting} чакат.{!settings.enabled && " Спряно е, затова чакащите не тръгват."}
              {going.problem && ` Пощата отговори: „${going.problem}“.`}
            </p>
          )}
          {!mail && <p className="mt-4 rounded-2xl bg-tomato/10 px-4 py-3 text-sm font-medium text-tomato">Пощата на сайта не е настроена, затова писмото не може да се включи.</p>}
          {!content && <p className="mt-4 rounded-2xl bg-tomato/10 px-4 py-3 text-sm font-medium text-tomato">Няма достатъчно нови и намалени продукти, затова писмо няма да тръгне.</p>}
        </Panel>

        {stats.length > 0 && results}

        {content && (
          <section aria-labelledby="letter-look">
            <h2 id="letter-look" className={`${H2} mb-3`}>
              Как изглежда
            </h2>
            <Panel className="space-y-6 p-5 sm:p-6">
              <div>
                <p className="text-sm text-ink-soft">Така ще се вижда в пощата, преди да го отворят:</p>
                <div className="mt-2 rounded-2xl border border-line p-3.5">
                  <p className="text-sm font-semibold">{site.name}</p>
                  <p className="font-semibold leading-snug">{content.subject}</p>
                  <p className="text-sm text-ink-soft">{content.preheader}</p>
                </div>
                <MailPreview src="/api/admin/letter" to={people(count)} subject={content.subject} label="Виж цялото писмо" />
              </div>
              <TrialLetter to={session.email} />
              <LetterSubject key={settings.subject} own={settings.subject} automatic={letterContent(choice, { day }).subject} />
            </Panel>
          </section>
        )}

        <section aria-labelledby="letter-products">
          <h2 id="letter-products" className={H2}>
            Продукти в следващото писмо
          </h2>
          <p className="mb-3 mt-0.5 text-sm text-ink-soft">Цените и наличностите се проверяват пак, когато писмото тръгва. Каквото е свършило, отпада само.</p>
          {choice.dropped.length > 0 && (
            <ul className="mb-3 space-y-1 rounded-2xl bg-lime px-4 py-3 text-sm">
              {choice.dropped.map((d) => (
                <li key={d.id}>
                  <strong>{d.name}</strong> отпадна от избраните: {said[d.why]}.
                </li>
              ))}
            </ul>
          )}
          <div className="grid items-start gap-6 xl:grid-cols-2">
            <Panel className="overflow-hidden">
              <h3 className="px-5 pb-2 pt-5 font-semibold">Промоции</h3>
              <LetterProducts half="promo" list={choice.promo.map(brief)} byHand={picks.promo !== null} size={LETTER_SIZE}>
                {choice.popular.length > 0 && (
                  <div className="mx-4 mb-4 flex items-start gap-3 rounded-2xl bg-lime px-4 py-3 text-sm sm:mx-5">
                    <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
                    <p>
                      Истински намалени са само {choice.promo.length}. На мястото на останалите писмото показва най-търсените с обичайните им цени: {choice.popular.map((p) => p.name).join(", ")}. За повече промоции пусни ги от{" "}
                      <Link href="/admin/promocii" className="font-semibold underline underline-offset-2">
                        Промоции
                      </Link>
                      .
                    </p>
                  </div>
                )}
              </LetterProducts>
            </Panel>
            <Panel className="overflow-hidden">
              <h3 className="px-5 pb-2 pt-5 font-semibold">Нови продукти</h3>
              <LetterProducts half="fresh" list={choice.fresh.map(brief)} byHand={picks.fresh !== null} size={LETTER_SIZE} />
            </Panel>
          </div>
        </section>

        {stats.length === 0 && results}

        <section aria-labelledby="letter-rules">
          <h2 id="letter-rules" className={`${H2} mb-3`}>
            Настройки
          </h2>
          <div className="grid items-start gap-6 xl:grid-cols-2">
            <Panel className="p-5 sm:p-6">
              <LetterRules audience={settings.audience} perDay={settings.perDay} all={all.list.length} kept={kept.list.length} />
            </Panel>
            <Panel className="p-5 sm:p-6">
              <LetterOptOut />
            </Panel>
          </div>
        </section>
      </div>
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<AdminSkeleton />}>
      <Letter />
    </Suspense>
  );
}
