import { AlertTriangle, BarChart3, CheckCircle2, CircleHelp, CircleSlash, ExternalLink, ListChecks, Newspaper, PencilLine, RefreshCw, Search, Settings, Timer, X, XCircle } from "lucide-react";
import { btn, FacebookIcon } from "@/components/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { type ComponentType, type ReactNode, Suspense } from "react";
import { AutoRefresh } from "@/components/admin/AutoRefresh";
import { AdminSkeleton, PageTitle, Panel, td, th } from "@/components/admin/bits";
import { Columns, StatTile } from "@/components/admin/charts";
import { FbAutoReplyForm } from "@/components/admin/FbAutoReplyForm";
import { FbBotPower } from "@/components/admin/FbBotPower";
import { FbExtensionCard } from "@/components/admin/FbExtensionCard";
import { FbHandProductForm } from "@/components/admin/FbHandProductForm";
import { FbStatedPricesButton } from "@/components/admin/FbStatedPricesButton";
import { FbArrivalForm, FbSupplyForm } from "@/components/admin/FbSupplyForms";
import { FbOrdersForm } from "@/components/admin/FbOrdersForm";
import { FbOutboxMarker } from "@/components/admin/FbOutboxMarker";
import { FbPostReadyButton } from "@/components/admin/FbPostReadyButton";
import { FbPostsReadyBar, FbPostTick } from "@/components/admin/FbPostsReady";
import { FbShareList } from "@/components/admin/FbShareList";
import { FbShareMarker } from "@/components/admin/FbShareMarker";
import { FbSwitches } from "@/components/admin/FbSwitches";
import { FB_SHARE_LIMITS, getFbShareSettings, recentFbShares } from "@/lib/fb-share";
import { FbReviewItem } from "@/components/admin/FbReviewItem";
import { requireAdmin } from "@/lib/auth";
import { isFbBotPaused } from "@/lib/fb-bot";
import { fbExtensionToken } from "@/lib/fb-ingest";
import { postSnippet } from "@/lib/fb-post-search";
import { ago, FB_PERIODS, FB_POSTS_SHOWN, fbDashboard, fbHealth, type FbPeriodId, runProblem, searchFbPosts } from "@/lib/fb-monitor";
import { fbMessageError, getFbOrderSettings, postFormValues, postHasPrice, postNotices, postPriceText, priceWaitsInText } from "@/lib/fb-orders";
import { FB_REPLY_LIMITS, getFbReplySettings } from "@/lib/fb-reply";
import { formatDate, formatPrice } from "@/lib/format";
import { lineName } from "@/lib/product-colors";
import extension from "../../../../extension/manifest.json";

export const metadata: Metadata = { title: "Поръчки от Facebook" };

const clock = new Intl.DateTimeFormat("bg-BG", { timeZone: "Europe/Sofia", hour: "2-digit", minute: "2-digit" });
const dayLabel = new Intl.DateTimeFormat("bg-BG", { timeZone: "Europe/Sofia", day: "numeric", month: "numeric" });
const sameDay = (a: number, b: number) => dayLabel.format(a) === dayLabel.format(b);
/** "14:35", or "утре в 08:10" / "12.11 в 08:10" when it is not today. */
const whenAt = (at: number, now: number) => (sameDay(at, now) ? clock.format(at) : `${sameDay(at, now + 86400000) ? "утре" : dayLabel.format(at)} в ${clock.format(at)}`);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const bgDay = (day: string) => day.split("-").reverse().join(".");
/** "на 20.11.2026", "от 20.11.2026 до 22.11.2026", "от 25.11.2026 нататък" */
const collectDays = (p: { from: string; to: string | null }) => (!p.to ? `от ${bgDay(p.from)} нататък` : p.to === p.from ? `на ${bgDay(p.from)}` : `от ${bgDay(p.from)} до ${bgDay(p.to)}`);

const RUN_KIND = { auto: "Автоматично", manual: "На ръка, всички постове", post: "На ръка, един пост" } as const;
const MESSAGE_PROBLEMS: Record<string, string> = {
  "no-button": "човекът не приема съобщения от този профил",
  "no-box": "чатът не се отвори",
  "wrong-person": "отвори се чат с друг човек",
  draft: "в чата има започнато съобщение",
  "not-sent": "Facebook не прие съобщението",
  "no-type": "текстът не можа да се напише в чата",
  "no-focus": "прозорецът на бота остана зад друг прозорец",
  "no-send": "бутонът за изпращане не се появи",
  "no-profile": "профилът на човека не се отвори",
  timeout: "страницата не се зареди навреме",
  unsure: "не е сигурно дали е тръгнало",
};

const HEALTH_STYLE = {
  ok: { box: "bg-[#cdebd3] text-[#0f3d26]", Icon: CheckCircle2 },
  warn: { box: "bg-sun/40 text-ink", Icon: AlertTriangle },
  bad: { box: "bg-tomato/15 text-ink ring-2 ring-tomato", Icon: XCircle },
  idle: { box: "bg-paper text-ink", Icon: CircleSlash },
} as const;

/**
 * A post in "Постове" that needs the admin: no price yet (its orders are at 0 €), or comments waiting to be
 * looked at. A missing price comes first: it is wrong in orders already made.
 */
type Attention = "price" | "review";
const attentionOf = (p: Parameters<typeof postHasPrice>[0] & { productId: number | null; pending: number; unclear: number }): Attention | null =>
  !p.productId && !postHasPrice(p) ? "price" : p.pending + p.unclear > 0 ? "review" : null;
const ATTENTION: Record<Attention, { row: string; bar: string; badge: string; legend: string }> = {
  price: { row: "bg-tomato/[0.08] hover:bg-tomato/15", bar: "shadow-[inset_4px_0_0_var(--color-tomato)]", badge: "bg-tomato text-white", legend: "без цена: поръчките от тях са на 0 €" },
  review: { row: "bg-sun/25 hover:bg-sun/40", bar: "shadow-[inset_4px_0_0_var(--color-sun)]", badge: "bg-sun text-ink", legend: "коментари чакат да ги видиш" },
};

type DashboardPost = Awaited<ReturnType<typeof fbDashboard>>["posts"][number];
type PostNotice = { name: string; orders: number[]; write: number[]; people: number; written: number; todo: number; last: Date | null };

/**
 * A post in "Постове": its name and the badge for what it needs, its product and price, links, and for one without a
 * product from the site the form to name and price it. The same in the table (computer) and in the cards (phone).
 */
function PostInfo({ post: p, look, toCheck, notice, q }: { post: DashboardPost; look: Attention | null; toCheck: number; notice?: PostNotice; q: string }) {
  return (
    <div className="flex items-start gap-3">
      {/* Ticked together with others in front of a post somebody still waits for; an empty place keeps the names in line. */}
      <div className="w-5 shrink-0 pt-1">{notice && notice.todo > 0 && <FbPostTick postId={p.id} name={p.productName} />}</div>
      <div className="min-w-0 flex-1">
      <Link href={`/admin/facebook/${p.id}`} className="break-words font-display text-lg font-bold leading-snug hover:text-forest hover:underline sm:text-xl">
        {p.productName}
      </Link>
      {look && (
        <span className={`ml-2 inline-block rounded-full px-2 py-0.5 align-middle text-[0.7rem] font-bold ${ATTENTION[look].badge}`}>
          {look === "price" ? "въведи цена" : `${toCheck} ${toCheck === 1 ? "коментар чака" : "коментара чакат"} теб`}
        </span>
      )}
      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-ink-soft">
        <span>{p.syncedAt ? `събран на ${formatDate(p.syncedAt)}` : `добавен на ${formatDate(p.createdAt)}`}</span>
        <span aria-hidden>·</span>
        {p.productId ? (
          <span>продукт от сайта</span>
        ) : (
          <span>
            без продукт от сайта ·{" "}
            {postPriceText(p) ?? (
              <>
                <span className="font-semibold text-tomato">без цена</span>
                {p.options.length > 0 && ` · ${p.options.join(", ")}`}
              </>
            )}
          </span>
        )}
        {p.closedAt && <span className="rounded bg-sand px-1.5 py-0.5 font-semibold">спрян</span>}
        {p.url && (
          <a href={p.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline">
            във Facebook <ExternalLink className="h-3 w-3" aria-hidden />
          </a>
        )}
      </p>
      {q && p.text && <p className="mt-1 max-w-xl break-words text-sm text-ink-soft">{postSnippet(p.text, q)}</p>}
      {notice && <FbPostReadyButton postId={p.id} name={p.productName} people={notice.people} written={notice.written} todo={notice.todo} last={notice.last?.getTime() ?? null} />}
      {!p.productId && (
        <details className="mt-2">
          <summary className="inline-flex min-h-9 cursor-pointer list-none items-center gap-1.5 rounded-full border border-line bg-paper px-3 py-1 text-xs font-semibold text-forest transition hover:border-ink [&::-webkit-details-marker]:hidden">
            <PencilLine className="h-3.5 w-3.5" aria-hidden />
            {postHasPrice(p) ? "Промени име и цена" : "Смени името, въведи цена"}
          </summary>
          <div className="mt-3 w-full max-w-xl rounded-2xl bg-sand/70 p-3 sm:p-4">
            <FbHandProductForm postId={p.id} name={p.productName} {...postFormValues(p)} />
            {!postHasPrice(p) && (
              <p className="mt-3 border-t border-line pt-3 text-xs text-ink-soft">
                Продуктът го има в сайта?{" "}
                <Link href={`/admin/facebook/${p.id}`} className="font-semibold text-forest hover:underline">
                  Избери го от сайта
                </Link>{" "}
                и отворените поръчки от поста ще вземат наличност и цена от него.
              </p>
            )}
          </div>
        </details>
      )}
      </div>
    </div>
  );
}
/** The parts of the page: what waits for the admin first, the rest behind the other tabs. */
const TABS = [
  { id: "todo", label: "За правене", Icon: ListChecks, about: "Всичко, което чака теб, по реда, в който се прави: отгоре надолу, стъпка по стъпка. Стъпка със зелено кръгче е свършена." },
  { id: "posts", label: "Постове", Icon: Newspaper, about: "Постовете от групата, които ботът чете, и продуктите от сайта, които той е публикувал в нея." },
  { id: "stats", label: "Какво е станало", Icon: BarChart3, about: "Числа за избрания период и дневник на това, което ботът е правил. Тук нищо не се натиска, само се гледа." },
  { id: "settings", label: "Настройки", Icon: Settings, about: "Какво да прави ботът сам, какво да пише на хората и как се инсталира разширението." },
] as const;
type TabId = (typeof TABS)[number]["id"];
const tabHref = (tab: TabId, period: FbPeriodId = "7") => {
  const query = [tab === "todo" ? "" : `tab=${tab}`, period === "7" ? "" : `period=${period}`].filter(Boolean).join("&");
  return query ? `/admin/facebook?${query}` : "/admin/facebook";
};

/**
 * The head every panel of the page has, so they all read the same way: what it is (the number of the step, or an
 * icon), its name, how much waits there, one sentence on what to do, and the longer explanation behind "Как работи?".
 */
function Head({
  step,
  Icon,
  title,
  count,
  unit = "",
  what,
  children,
}: {
  step?: number;
  Icon?: ComponentType<{ className?: string }>;
  title: string;
  count?: number;
  unit?: string;
  what: ReactNode;
  children?: ReactNode;
}) {
  const waits = (count ?? 0) > 0;
  return (
    <div className="px-5 pt-5 sm:px-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {step != null ? (
          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-base font-bold tabular-nums ${waits ? "bg-forest text-cream" : "bg-[#cdebd3] text-[#0f3d26]"}`} aria-hidden>
            {step}
          </span>
        ) : (
          Icon && <Icon className="h-5 w-5 shrink-0 text-forest" aria-hidden />
        )}
        <h2 className="font-display text-lg font-semibold">
          {step != null && <span className="sr-only">Стъпка {step}: </span>}
          {title}
        </h2>
        {count != null &&
          (waits ? (
            <span className="rounded-full bg-sun/60 px-2.5 py-0.5 text-sm font-bold tabular-nums">
              {count}
              {unit && ` ${unit}`}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#cdebd3] px-2.5 py-0.5 text-xs font-bold text-[#0f3d26]">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
              няма нищо за правене
            </span>
          ))}
      </div>
      <p className="mt-2 max-w-3xl text-[0.95rem]">{what}</p>
      {children && (
        <details className="mt-2">
          <summary className="inline-flex min-h-9 cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-forest hover:underline [&::-webkit-details-marker]:hidden">
            <CircleHelp className="h-4 w-4" aria-hidden />
            Как работи?
          </summary>
          <div className="mt-1 max-w-3xl space-y-1.5 rounded-2xl bg-sand/60 p-4 text-sm text-ink-soft">{children}</div>
        </details>
      )}
    </div>
  );
}

async function AdminFacebook({ searchParams }: Pick<PageProps<"/admin/facebook">, "searchParams">) {
  await requireAdmin();
  const query = await searchParams;
  const askedTab = String(query.tab ?? "");
  const tab: TabId = TABS.some((t) => t.id === askedTab) ? (askedTab as TabId) : "todo";
  const asked = String(query.period ?? "");
  const period: FbPeriodId = FB_PERIODS.some((p) => p.id === asked) ? (asked as FbPeriodId) : "7";
  const q = tab === "posts" ? String(query.q ?? "").trim().slice(0, 100) : "";
  const [data, found, reply, orderSettings, shareSettings, shares, notices, paused] = await Promise.all([
    fbDashboard(period),
    searchFbPosts(q),
    getFbReplySettings(),
    getFbOrderSettings(),
    getFbShareSettings(),
    recentFbShares(),
    postNotices(),
    isFbBotPaused(),
  ]);
  const { now, state, lastRun, stats } = data;
  const listed = found?.posts ?? data.posts;
  const failedMessages = data.openMessages.filter((m) => m.message.status === "failed").length;
  const waitingMessages = data.openMessages.filter((m) => m.message.status === "pending").length;
  const working = fbHealth({ state, lastRun, latestVersion: extension.version, failedMessages, waitingMessages, now });
  // Stopped from the site: that is the news, whatever else is true of the extension.
  const health = paused
    ? {
        level: "idle" as const,
        title: "Ботът е спрян",
        notes: [
          "Спрял си го от бутона „Спри бота“ горе. Не събира сам, не пише на хора и не публикува продукти, докато не натиснеш „Пусни бота“.",
          waitingMessages > 0 ? `${waitingMessages} ${waitingMessages === 1 ? "съобщение чака" : "съобщения чакат"} и ще ${waitingMessages === 1 ? "тръгне" : "тръгнат"}, щом го пуснеш.` : "",
          "Събирането на ръка, с кръглия бутон в групата, работи и сега.",
        ].filter(Boolean),
      }
    : working;
  const style = HEALTH_STYLE[health.level];
  // Posts read by an older extension leave no run behind: the last reading of any post still tells when it last worked.
  const lastRead = lastRun?.finishedAt.getTime() ?? Math.max(0, ...data.posts.map((p) => p.syncedAt?.getTime() ?? 0));
  const periodLabel = FB_PERIODS.find((p) => p.id === period)!.label.toLowerCase();

  const customerComments = stats.comments - stats.answers;
  const bySelf = customerComments > 0 ? Math.round((stats.orderedAuto / customerComments) * 100) : null;
  const pendingNow = data.review.filter((r) => !r.unclear).length;
  const unclearNow = data.review.length - pendingNow;
  const demandTotal = data.demand.reduce((sum, d) => sum + d.toOrder, 0);
  // Posts whose text states a price the script has not taken yet.
  const pricesWaiting = data.posts.filter(priceWaitsInText).length;
  // How many posts need the admin, by what: shown in colour in "Постове".
  const needing = { price: 0, review: 0 };
  for (const p of data.posts) {
    const look = attentionOf(p);
    if (look) needing[look]++;
  }

  const toOrderProducts = data.demand.filter((d) => d.toOrder > 0).length;
  // What the tabs show next to their names: how much waits behind each.
  const waiting: Partial<Record<TabId, number>> = { todo: data.review.length + toOrderProducts + data.incoming.length + failedMessages, posts: needing.price };
  // What the bot does by itself right now, shown under its state on every tab.
  const doing = [
    { label: "Събира сам", on: state ? state.auto.enabled : null },
    { label: "Добавя в поръчки сам", on: orderSettings.auto },
    { label: "Добавя и без наличност", on: orderSettings.overStock },
    { label: "Пише при „Готова за взимане“", on: orderSettings.notify },
    { label: "Отговаря под коментара", on: reply.enabled },
    { label: "Публикува новите продукти", on: shareSettings.auto },
  ];

  return (
    <>
      <AutoRefresh seconds={60} />
      <PageTitle
        title="Поръчки от Facebook"
        sub="Ботът чете коментарите в групата и ги прави на поръчки. Тук виждаш какво чака теб и казваш на бота какво да прави."
        action={<FbBotPower paused={paused} />}
      />
      <FbOutboxMarker pending={waitingMessages} />
      <FbShareMarker stamp={shares.find((r) => r.share.status === "pending")?.share.id ?? null} />

      {/* Is the script all right? */}
      <section className={`mb-6 rounded-card p-5 shadow-soft sm:p-6 ${style.box}`} aria-label="Състояние на бота">
        <div className="flex flex-wrap items-start gap-4">
          <style.Icon className="mt-0.5 h-8 w-8 shrink-0" aria-hidden />
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-xl font-semibold">{health.title}</h2>
            {health.notes.length > 0 ? (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[0.95rem]">
                {health.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-[0.95rem]">Събира по график, постовете се отварят и няма неизпратени съобщения.</p>
            )}
          </div>
        </div>
        <dl className="mt-5 hidden gap-x-6 gap-y-3 text-sm sm:grid sm:grid-cols-2 xl:grid-cols-4">
          <div>
            <dt className="opacity-70">Последно събиране</dt>
            <dd className="font-semibold">{lastRead > 0 ? `${ago(now - lastRead)}${lastRun ? ` · ${RUN_KIND[lastRun.kind].toLowerCase()}` : ""}` : "още няма"}</dd>
          </div>
          <div>
            <dt className="opacity-70">Следващо автоматично</dt>
            <dd className="font-semibold">
              {!state ? "няма данни" : !state.auto.enabled ? "изключено" : state.nextAt ? `около ${whenAt(state.nextAt, now)}` : "няма насрочено"}
              {state?.auto.enabled && <span className="font-normal opacity-70"> · през {state.auto.min}–{state.auto.max} мин, {state.auto.from}–{state.auto.to} ч</span>}
            </dd>
          </div>
          <div>
            <dt className="opacity-70">Разширение</dt>
            <dd className="font-semibold">
              {state ? `версия ${state.version}` : "не се е обаждало"}
              {state && <span className="font-normal opacity-70"> · обади се {ago(now - state.at)}</span>}
            </dd>
          </div>
          <div>
            <dt className="opacity-70">Съобщения до клиенти</dt>
            <dd className="font-semibold">{waitingMessages + failedMessages === 0 ? "няма чакащи" : `${waitingMessages} чакат${failedMessages > 0 ? ` · ${failedMessages} неуспешни` : ""}`}</dd>
          </div>
        </dl>
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-current/15 pt-4 text-sm">
          <span className="opacity-70">{paused ? "Като го пуснеш пак:" : "Ботът в момента:"}</span>
          {doing.map((d) => (
            <span key={d.label} className="inline-flex items-center gap-1.5 rounded-full bg-white/60 px-2.5 py-1 font-medium text-ink">
              <span className={`h-2.5 w-2.5 rounded-full ${d.on ? "bg-[#1f8a4c]" : "bg-ink/30"}`} aria-hidden />
              {d.label}: <span className="font-bold">{d.on == null ? "няма данни" : d.on ? "да" : "не"}</span>
            </span>
          ))}
          <Link href={tabHref("settings")} className="font-semibold underline">
            Промени
          </Link>
        </div>
      </section>

      {/* Where on the page: what waits for the admin, the posts, what happened, the settings. */}
      <nav aria-label="Раздели" className="mb-3 grid grid-cols-2 gap-1 rounded-card bg-paper p-1.5 shadow-soft sm:flex">
        {TABS.map((t) => {
          const n = waiting[t.id] ?? 0;
          return (
            <Link
              key={t.id}
              href={tabHref(t.id, t.id === "stats" ? period : "7")}
              aria-current={t.id === tab ? "page" : undefined}
              className={`inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl px-3 py-2 font-semibold transition ${t.id === tab ? "bg-forest text-cream" : "text-ink-soft hover:bg-sand hover:text-ink"}`}
            >
              <t.Icon className="h-5 w-5 shrink-0" aria-hidden />
              {t.label}
              {n > 0 && <span className={`rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${t.id === "posts" ? "bg-tomato text-white" : "bg-sun text-ink"}`}>{n}</span>}
            </Link>
          );
        })}
      </nav>
      <p className="mb-6 px-1 text-sm text-ink-soft">{TABS.find((t) => t.id === tab)!.about}</p>

      {tab === "todo" && (
        <div className="space-y-6">
          {needing.price > 0 && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card bg-tomato/10 px-5 py-4 text-[0.95rem] ring-2 ring-tomato">
              <AlertTriangle className="h-5 w-5 shrink-0 text-tomato" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="font-semibold">{plural(needing.price, "пост е", "поста са")} без цена.</span> Поръчките от тях са на 0 €, докато не въведеш цена.
              </span>
              <Link href={tabHref("posts")} className="font-semibold text-forest underline">
                Въведи цена в „Постове“
              </Link>
            </p>
          )}

          {/* Comments a person should look at */}
          <Panel className="min-w-0">
            <Head step={1} title="Провери коментарите" count={data.review.length} what="Прочети какво е написал човекът. Ако е поръчка, избери бройката и натисни „Добави към поръчката“. Ако не е, натисни „Не е поръчка“.">
              <p>Тук идват само коментарите, които ботът не е сложил сам в поръчка: без ясна бройка, без избран цвят или размер, над наличността, или които не приличат на поръчка.</p>
              <p>Добавеният коментар влиза в поръчката на човека (една поръчка на човек). Отметнатият изчезва оттук и не се брои никъде.</p>
            </Head>
          {data.review.length === 0 ? (
            <p className="px-5 py-10 text-center text-ink-soft">Няма коментари за проверка.</p>
          ) : (
            <ul className="mt-3 max-h-[46rem] divide-y divide-line overflow-y-auto border-t border-line">
              {data.review.map((r) => (
                <FbReviewItem
                  key={r.claim.id}
                  row={{
                    id: r.claim.id,
                    name: r.claim.name,
                    comment: r.claim.comment,
                    qty: r.qty,
                    postId: r.post.id,
                    postName: r.post.name,
                    link: r.post.url && r.claim.fbCommentId ? `${r.post.url}${r.post.url.includes("?") ? "&" : "?"}comment_id=${r.claim.fbCommentId}` : r.post.url,
                    hasProduct: r.post.hasProduct,
                    colors: r.colors,
                    picked: r.picked,
                    stock: r.stock,
                    why: r.why,
                    unclear: r.unclear,
                    when: formatDate(r.claim.createdAt),
                  }}
                />
              ))}
            </ul>
          )}
          </Panel>

          {/* How much of each product people asked for */}
          <Panel className="min-w-0">
            <Head
              step={2}
              title="Поръчай от доставчика"
              count={demandTotal}
              unit="бр"
              what="Това са бройките, които хората са поискали и още не си поръчал. Поръчай ги от доставчика и натисни „Поръчах“ при продукта. Ако вече ги имаш в магазина, натисни „В магазина са“."
            >
              <p>„За поръчка“ чакат да ги поръчаш от доставчика, по реда на коментарите. След „Поръчах“ минават в стъпка 3 и броенето за продукта започва отначало.</p>
              <p>„На път“ са поръчани и чакат да пристигнат. „В магазина“ са за поръчки, които още не са взети. „Чакат проверка“ са коментари от стъпка 1, които още не са в поръчка. „В сайта“ е наличността в магазина.</p>
              <p>„В магазина са“ отбелязва, че бройките вече са тук, без да ги поръчваш.</p>
            </Head>
          {data.demand.length === 0 ? (
            <p className="px-5 py-10 text-center text-ink-soft">Още няма поръчки от групата.</p>
          ) : (
            <>
            {/* On a phone: a card per product with its numbers under it. */}
            <ul className="mt-3 divide-y divide-line border-t border-line md:hidden">
              {data.demand.map((d) => (
                <li key={d.key} className={`px-5 py-4 ${d.toOrder > 0 ? "bg-sun/15" : ""}`}>
                  {d.productId != null ? (
                    <Link href={`/admin/produkti/${d.productId}`} className="font-medium hover:text-forest">
                      {d.name}
                    </Link>
                  ) : (
                    <span className="font-medium">{d.name}</span>
                  )}
                  <p className="text-xs">
                    <Link href={`/admin/porachki?stoka=${encodeURIComponent(d.key)}`} className="text-ink-soft hover:text-forest hover:underline">
                      поръчките с този продукт
                    </Link>
                  </p>
                  <dl className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
                    {[
                      { label: "За поръчка", value: d.toOrder, strong: d.toOrder > 0, note: d.toOrder > 0 ? plural(d.people, "поръчка", "поръчки") : "поръчано" },
                      { label: "На път", value: d.onTheWay },
                      { label: "В магазина", value: d.inShop },
                      { label: "Чакат проверка", value: d.review },
                      { label: "В сайта", value: d.stock },
                    ].map((s) => (
                      <div key={s.label} className={`rounded-xl px-1.5 py-2 ${s.strong ? "bg-paper shadow-soft" : "bg-sand/60"}`}>
                        <dt className="text-ink-soft">{s.label}</dt>
                        <dd className={`mt-0.5 tabular-nums ${s.strong ? "text-lg font-bold" : "font-semibold"}`}>{s.value == null || s.value === 0 ? "—" : `${s.value} бр`}</dd>
                        {s.note && <dd className="text-[0.7rem] text-ink-soft">{s.note}</dd>}
                      </div>
                    ))}
                  </dl>
                  {d.toOrder > 0 && (
                    <div className="mt-3">
                      <FbSupplyForm goods={d.key} toOrder={d.toOrder} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
            <div className="mt-2 hidden overflow-x-auto p-1 md:block">
              <table className="w-full min-w-[40rem] text-[0.95rem]">
                <thead>
                  <tr>
                    <th className={th}>Продукт</th>
                    <th className={`${th} text-right`}>За поръчка</th>
                    <th className={`${th} text-right`}>На път</th>
                    <th className={`${th} text-right`}>В магазина</th>
                    <th className={`${th} text-right`}>Чакат проверка</th>
                    <th className={`${th} text-right`}>В сайта</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.demand.map((d) => (
                    <tr key={d.key} className={d.toOrder > 0 ? "bg-sun/15" : ""}>
                      <td className={td}>
                        {d.productId != null ? (
                          <Link href={`/admin/produkti/${d.productId}`} className="font-medium hover:text-forest">
                            {d.name}
                          </Link>
                        ) : (
                          <span className="font-medium">{d.name}</span>
                        )}
                        <p className="text-xs">
                          <Link href={`/admin/porachki?stoka=${encodeURIComponent(d.key)}`} className="text-ink-soft hover:text-forest hover:underline">
                            поръчките с този продукт
                          </Link>
                        </p>
                        {d.toOrder > 0 && (
                          <div className="mt-2">
                            <FbSupplyForm goods={d.key} toOrder={d.toOrder} />
                          </div>
                        )}
                      </td>
                      <td className={`${td} text-right tabular-nums`}>
                        {d.toOrder > 0 ? (
                          <>
                            <span className="text-lg font-bold">{d.toOrder}</span> бр<p className="text-xs text-ink-soft">{plural(d.people, "поръчка", "поръчки")}</p>
                          </>
                        ) : (
                          <span className="text-xs font-semibold text-forest">поръчано</span>
                        )}
                      </td>
                      <td className={`${td} text-right tabular-nums ${d.onTheWay > 0 ? "" : "text-ink-soft"}`}>{d.onTheWay > 0 ? `${d.onTheWay} бр` : "—"}</td>
                      <td className={`${td} text-right tabular-nums ${d.inShop > 0 ? "font-semibold text-[#0f3d26]" : "text-ink-soft"}`}>{d.inShop > 0 ? `${d.inShop} бр` : "—"}</td>
                      <td className={`${td} text-right tabular-nums ${d.review > 0 ? "font-semibold" : "text-ink-soft"}`}>{d.review > 0 ? `${d.review} бр` : "—"}</td>
                      <td className={`${td} text-right tabular-nums`}>{d.stock == null ? <span className="text-ink-soft">—</span> : `${d.stock} бр`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )}
          </Panel>

          {/* Goods ordered from the supplier and on their way */}
          <Panel className="min-w-0">
            <Head step={3} title="Отбележи какво е пристигнало" count={data.incoming.length} what="Когато стоката от доставчика дойде, напиши колко броя реално са дошли и натисни „Пристигна“ („Махни“, ако няма да дойде).">
              <p>Поръчките, на които вече е дошло всичко, стават „Готова за взимане“ и клиентите получават съобщение в чата си във Facebook.</p>
              <p>Ако е дошло по-малко, първи получават хората, писали първи, а останалите бройки се връщат в стъпка 2.</p>
            </Head>
          {data.incoming.length === 0 ? (
            <p className="px-5 py-8 text-center text-ink-soft">Няма поръчано, което чака да пристигне.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line border-t border-line">
              {data.incoming.map((s) => (
                <li key={s.id} className="px-5 py-4">
                  <p className="font-semibold">{lineName(s.name, s.color)}</p>
                  <p className="mt-0.5 text-sm text-ink-soft">
                    Поръчани {s.qty} бр на {formatDate(s.createdAt)} · за {plural(s.people, "поръчка", "поръчки")} ({s.pieces} бр)
                    {s.qty > s.pieces && ` · ${s.qty - s.pieces} бр в повече`}
                    {s.completes > 0 && ` · ще направи готови ${plural(s.completes, "поръчка", "поръчки")}`}
                  </p>
                  <div className="mt-2">
                    <FbArrivalForm id={s.id} qty={s.qty} />
                  </div>
                </li>
              ))}
            </ul>
          )}
          </Panel>

          {/* Messages to customers that have not gone out */}
          <Panel className="min-w-0">
            <Head
              step={4}
              title="Виж съобщенията, които не са тръгнали"
              count={failedMessages}
              what={
                orderSettings.notify
                  ? "При „Готова за взимане“ ботът пише на човека в чата. Ако някое съобщение не е изпратено, отвори поръчката и пиши на човека сам."
                  : "Съобщението при „Готова за взимане“ е изключено в „Настройки“: ботът не пише на никого и ти известяваш хората сам."
              }
            >
              <p>„Чака разширението“ значи, че съобщението ще тръгне само, щом Chrome с разширението е отворен. Нищо не се прави.</p>
              <p>„Не е изпратено“ значи, че Facebook не го е приел (например човекът не приема съобщения). Номерът вдясно отваря поръчката.</p>
            </Head>
            {data.openMessages.length === 0 ? (
              <p className="px-5 py-8 text-center text-ink-soft">Няма чакащи и неизпратени съобщения.</p>
            ) : (
              <ul className="mt-3 divide-y divide-line border-t border-line">
                {data.openMessages.map(({ message, order }) => (
                  <li key={message.id} className="flex flex-wrap items-baseline justify-between gap-x-3 px-5 py-3 text-sm">
                    <span>
                      <span className="font-semibold">{message.name}</span>{" "}
                      <span className={message.status === "failed" ? "font-medium text-tomato" : "text-ink-soft"}>
                        {message.status === "failed" ? `не е изпратено: ${MESSAGE_PROBLEMS[fbMessageError(message.error).code] ?? message.error}` : "чака разширението"}
                      </span>
                    </span>
                    <Link href={`/admin/porachki/${order.id}`} className="font-semibold text-forest hover:underline">
                      {order.number}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}

      {tab === "posts" && (
        <div className="space-y-6">
          {/* The posts the script walks through */}
          <Panel className="min-w-0">
            <Head
              Icon={Newspaper}
              title="Постове, които ботът чете"
              what="Всеки ред е един пост от групата. Натисни името му, за да видиш коментарите под него. Оцветените редове чакат теб."
            >
              <p>Пост с продукт от сайта взима името, цената и наличността от сайта.</p>
              <p>Пост без продукт от сайта прави поръчките със заглавието си като име на продукта и с цената, написана в него. С „Промени име и цена“ ги поправяш тук.</p>
              <p>„Спрян“ пост вече не се чете. Ботът следи един пост 14 дни.</p>
              <p>
                „Пиши на всички, че е за взимане“ се натиска, когато продуктът от поста е в магазина. Ботът го отбелязва като пристигнал във всяка отворена поръчка и пише на всеки човек в чата му във Facebook. Ако с това
                цялата поръчка на човека е тук, тя става „Готова за взимане“; ако чака и други продукти, в съобщението пише, че те още се очакват. Под всеки продукт в съобщението стои линкът към поста му в групата, а текстът се сменя в „Настройки“. До бутона остава
                на колко души е писано, а в самата поръчка до продукта пише „писано на клиента“. Ако продуктът е дошъл само за част от хората, отвори поста (натисни името му): там избираш с отметки на кого да се пише.
              </p>
              <p>
                Дошли са продукти от няколко поста? Сложи отметка пред всеки и натисни „Пиши, че е за взимане“ в лентата, която се появява долу. Отметките се пазят, докато търсиш други постове. Човек, който чака продукти от
                няколко отбелязани поста, получава едно съобщение за всички.
              </p>
              {data.periods.length > 0 && (
                <p>
                  Събира от постове, публикувани <span className="font-semibold text-ink">{data.periods.map(collectDays).join("; ")}</span>; останалите подминава. Датите се сменят в „Настройки“.
                </p>
              )}
            </Head>
            <div className="px-5 sm:px-6">
            {(["price", "review"] as const).some((k) => needing[k] > 0) && (
              <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
                {(["price", "review"] as const)
                  .filter((k) => needing[k] > 0)
                  .map((k) => (
                    <li key={k} className="inline-flex items-center gap-1.5">
                      <span className={`inline-block h-3 w-3 rounded-sm ${ATTENTION[k].row} ${ATTENTION[k].bar}`} aria-hidden />
                      <span className="font-semibold">{plural(needing[k], "пост", "поста")}</span> {ATTENTION[k].legend}
                    </li>
                  ))}
              </ul>
            )}
            {pricesWaiting > 0 && <FbStatedPricesButton waiting={pricesWaiting} />}
            </div>
          {data.posts.length > 0 && (
            <div className="mt-4 px-5 sm:px-6">
              {/* A new key per search: the field follows the address, also after "Изчисти". */}
              <form key={q} action="/admin/facebook" role="search" className="flex flex-wrap gap-2">
                <input type="hidden" name="tab" value="posts" />
                <label htmlFor="fb-posts-q" className="sr-only">
                  Търсене в постовете
                </label>
                <div className="relative min-w-0 flex-1 basis-56">
                  <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-ink-soft" aria-hidden />
                  <input id="fb-posts-q" name="q" type="search" defaultValue={q} maxLength={100} placeholder="Търси по думи от поста…" autoComplete="off" className="field h-11 bg-paper pl-11" />
                </div>
                <button type="submit" className={`${btn.primary} h-11 px-5`}>
                  Търси
                </button>
                {q && (
                  <Link href={tabHref("posts")} className={`${btn.ghost} h-11 px-4`} aria-label="Изчисти търсенето">
                    <X className="h-4 w-4" aria-hidden />
                  </Link>
                )}
              </form>
              {found && found.total > 0 ? (
                <p className="mt-2 text-sm text-ink-soft" role="status">
                  {found.total === 1 ? "Намерен е" : "Намерени са"} <span className="font-semibold text-ink">{plural(found.total, "пост", "поста")}</span> с „{q}“
                  {found.total > listed.length && `, показани са последно събраните ${listed.length}`}.
                </p>
              ) : (
                !found && data.posts.length >= FB_POSTS_SHOWN && <p className="mt-2 text-sm text-ink-soft">Показани са последно събраните {FB_POSTS_SHOWN} поста. Търсачката намира и по-старите.</p>
              )}
            </div>
          )}
          {listed.length === 0 ? (
            <p className="px-5 py-10 text-center text-ink-soft" role="status">
              {q ? `Няма пост с „${q}“. Опитай с по-малко думи или само с началото на думата.` : "Ботът още не е прочел нито един пост."}
            </p>
          ) : (
            <>
            {/* On a phone: a card per post, its numbers in a row and its form full width. */}
            <ul className="mt-3 divide-y divide-line border-t border-line md:hidden">
              {listed.map((p) => {
                const toCheck = p.pending + p.unclear;
                const look = attentionOf(p);
                return (
                  <li key={p.id} className={`px-5 py-4 ${look ? `${ATTENTION[look].row} ${ATTENTION[look].bar}` : ""}`}>
                    <PostInfo post={p} look={look} toCheck={toCheck} notice={notices.get(p.id)} q={q} />
                    <dl className="mt-3 grid grid-cols-4 gap-1.5 text-center text-xs">
                      {[
                        { label: "Коментари", value: String(p.comments) },
                        { label: "Поръчки", value: `${p.ordered}`, note: `${p.orderedQty} бр` },
                        { label: "Проверка", value: toCheck > 0 ? String(toCheck) : "няма", strong: toCheck > 0 },
                        { label: "Четен", value: p.syncedAt ? ago(now - p.syncedAt.getTime()) : "на ръка" },
                      ].map((s) => (
                        <div key={s.label} className={`rounded-xl px-1 py-1.5 ${s.strong ? "bg-sun/50" : "bg-sand/60"}`}>
                          <dt className="text-ink-soft">{s.label}</dt>
                          <dd className="mt-0.5 font-semibold tabular-nums">{s.value}</dd>
                          {s.note && <dd className="text-[0.7rem] text-ink-soft">{s.note}</dd>}
                        </div>
                      ))}
                    </dl>
                  </li>
                );
              })}
            </ul>
            <div className="mt-2 hidden overflow-x-auto p-1 md:block">
              <table className="w-full min-w-[36rem] text-[0.95rem]">
                <thead>
                  <tr>
                    <th className={th}>Продукт в поста</th>
                    <th className={`${th} text-right`}>Коментари</th>
                    <th className={`${th} text-right`}>Поръчки</th>
                    <th className={`${th} text-right`}>За проверка</th>
                    <th className={`${th} text-right`}>Четен</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {listed.map((p) => {
                    const toCheck = p.pending + p.unclear;
                    const look = attentionOf(p);
                    return (
                      <tr key={p.id} className={`transition ${look ? ATTENTION[look].row : "hover:bg-sand/60"}`}>
                        <td className={`${td} ${look ? ATTENTION[look].bar : ""}`}>
                          <PostInfo post={p} look={look} toCheck={toCheck} notice={notices.get(p.id)} q={q} />
                        </td>
                        <td className={`${td} text-right tabular-nums`}>{p.comments}</td>
                        <td className={`${td} text-right tabular-nums`}>
                          <span className="font-semibold">{p.ordered}</span>
                          <p className="text-xs text-ink-soft">{p.orderedQty} бр</p>
                        </td>
                        <td className={`${td} text-right`}>
                          {toCheck > 0 ? <span className="rounded-full bg-sun/50 px-2.5 py-1 text-xs font-bold tabular-nums">{toCheck}</span> : <span className="text-xs font-semibold text-forest">няма</span>}
                        </td>
                        <td className={`${td} whitespace-nowrap text-right text-xs text-ink-soft`}>{p.syncedAt ? ago(now - p.syncedAt.getTime()) : "на ръка"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </>
          )}
            <FbPostsReadyBar posts={[...notices].filter(([, n]) => n.todo > 0).map(([id, n]) => ({ id, name: n.name, orders: n.orders, write: n.write }))} />
          </Panel>

          {/* Products of the site the bot posted in the group */}
          <Panel className="min-w-0">
            <Head Icon={FacebookIcon} title="Продукти, публикувани в групата" what="Продуктите от сайта, които ботът е пуснал или ще пусне като пост в групата. Чакащ пост може да се откаже, а неуспешен да се пусне пак.">
              <p>Пост се пуска с бутона „Публикувай в групата“ при продукта, а за новите продукти сам, ако ключът „Публикува новите продукти“ в „Настройки“ е включен.</p>
              <p>Между два поста ботът изчаква поне {FB_SHARE_LIMITS.gapMinutes} минути. Пост, който чака повече от {FB_SHARE_LIMITS.maxWaitHours} часа, се отказва сам.</p>
            </Head>
            {shares.length === 0 ? (
              <p className="px-5 py-8 text-center text-ink-soft">Още няма публикувани продукти.</p>
            ) : (
              <div className="mt-3 border-t border-line px-5">
                <FbShareList rows={shares} />
              </div>
            )}
          </Panel>
        </div>
      )}

      {tab === "stats" && (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <span className="text-sm font-semibold">Период:</span>
            <nav aria-label="Период" className="flex rounded-full bg-paper p-1 shadow-soft">
              {FB_PERIODS.map((p) => (
                <Link
                  key={p.id}
                  href={tabHref("stats", p.id)}
                  aria-current={p.id === period ? "page" : undefined}
                  className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${p.id === period ? "bg-forest text-cream" : "text-ink-soft hover:text-ink"}`}
                >
                  {p.label}
                </Link>
              ))}
            </nav>
          </div>

      {/* The period's numbers */}
      <ul className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label={`Прочетени коментари (${periodLabel})`} value={String(stats.comments)} hint={`Отговори на магазина и под други коментари: ${stats.answers}`} />
        <StatTile
          label="Станали поръчки"
          value={String(stats.orderedAll)}
          hint={`${stats.orderedAuto} сами · ${stats.orderedByHand} добавени от човек${bySelf != null ? ` · ${bySelf}% от коментарите на клиенти минават без човек` : ""}`}
        />
        <li className={`rounded-card p-5 shadow-soft ${data.review.length > 0 ? "bg-sun/30 ring-2 ring-sun" : "bg-paper"}`}>
          <p className="text-sm text-ink-soft">За проверка сега</p>
          <p className="mt-1 text-3xl font-bold tabular-nums">{data.review.length}</p>
          <p className="mt-1 text-xs text-ink-soft">
            {data.review.length === 0 ? "Всеки коментар е или в поръчка, или отметнат." : `${pendingNow} чакат · ${unclearNow} не са разпознати като поръчка`}
          </p>
        </li>
        <StatTile label="Клиенти с поръчка" value={String(stats.people)} hint={`${plural(stats.orders, "поръчка", "поръчки")} · ${stats.pieces} бр · ${formatPrice(stats.total)}`} />
        <StatTile label="Отговори под коментари" value={String(stats.replied)} hint={reply.enabled ? "„Записвам си“ от бота или отговор на ръка" : "Автоматичният отговор е изключен"} />
        <StatTile label="Готови за взимане" value={String(stats.readyOrders)} hint={`${plural(stats.messages.sent, "съобщение изпратено", "съобщения изпратени")} в чата${stats.messages.failed > 0 ? ` · ${stats.messages.failed} неуспешни` : ""}`} />
        <StatTile label="Постове, които ботът следи" value={String(data.posts.filter((p) => !p.closedAt).length)} hint={`${data.posts.filter((p) => p.closedAt).length} спрени · следи пост 14 дни`} />
        <StatTile label="Пропуснати от човек" value={String(stats.dismissed)} hint="Коментари, отметнати като „не е поръчка“" />
      </ul>

          <div className="grid items-start gap-6 xl:grid-cols-2">
            <Panel className="min-w-0 pb-5">
              <Head Icon={BarChart3} title="Коментари по дни" what="Колко коментара е прочел ботът всеки ден през последните 14 дни. Посочи колона, за да видиш колко от тях са станали поръчки." />
              <div className="mt-4 px-5 sm:px-6">
            <Columns
              height="h-36"
              points={data.days.map((d) => ({
                key: d.day,
                label: `${Number(d.day.slice(8))}.${Number(d.day.slice(5, 7))}`,
                value: d.comments,
                tip: `${plural(d.comments, "коментар", "коментара")}, ${plural(d.ordered, "поръчка", "поръчки")}`,
              }))}
            />
              </div>
            </Panel>

            {/* What the script did, run by run */}
            <Panel className="min-w-0">
              <Head Icon={RefreshCw} title="Дневник на бота" what="Всяко пускане на бота: кога, колко поста е отворил и колко нови заявки е намерил. Червен ред значи, че нещо не е минало.">
                <p>„Автоматично“ е пускане по график. „На ръка“ е пускане от бутона в групата.</p>
                <p>„Без нови коментари“ са постове, които ботът е подминал, защото под тях няма нищо ново.</p>
              </Head>
            {data.runs.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-ink-soft">Още няма записани събирания. Записват се от версия 1.4.0 на разширението нататък.</p>
            ) : (
              <ol className="mt-3 divide-y divide-line border-t border-line">
                {data.runs.map((r) => {
                  const took = Math.max(1, Math.round((r.finishedAt.getTime() - r.startedAt.getTime()) / 1000));
                  const problem = runProblem(r.problem);
                  return (
                    <li key={r.id} className="px-5 py-3 text-sm">
                      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <span className="font-semibold">
                          {RUN_KIND[r.kind]}
                          {r.stopped && <span className="ml-2 rounded bg-sand px-1.5 py-0.5 text-xs">прекъснато</span>}
                        </span>
                        <span className="text-xs text-ink-soft">
                          {formatDate(r.finishedAt)} · <Timer className="inline h-3 w-3" aria-hidden /> {took >= 60 ? `${Math.round(took / 60)} мин` : `${took} сек`}
                        </span>
                      </p>
                      <p className="mt-0.5 text-ink-soft">
                        {r.seen > 0 ? `Видя ${plural(r.seen, "пост", "поста")} в групата, отвори ${r.visited}` : plural(r.visited, "пост", "поста")}
                        {r.failed > 0 && <span className="font-semibold text-tomato"> ({r.failed} {r.failed === 1 ? "не се отвори" : "не се отвориха"})</span>} · {plural(r.added, "нова заявка", "нови заявки")} · {r.ordered} в поръчки
                        {r.replied > 0 && ` · ${plural(r.replied, "отговор", "отговора")}`}
                        {r.unchanged > 0 && ` · ${r.unchanged} без нови коментари`}
                        {r.skippedOld > 0 && ` · ${plural(r.skippedOld, "пост извън датите подминат", "поста извън датите подминати")}`}
                      </p>
                      {problem && <p className="mt-0.5 font-medium text-tomato">{problem}</p>}
                    </li>
                  );
                })}
              </ol>
            )}
            </Panel>
          </div>
        </>
      )}

      {/* Always on the page, also when another tab is shown: the extension connects to the site through its card here. */}
      <div className={tab === "settings" ? "" : "hidden"}>
      <FbSwitches
        values={{ orders: orderSettings.auto, overStock: orderSettings.overStock, notify: orderSettings.notify, reply: reply.enabled, share: shareSettings.auto }}
        collecting={state ? { on: state.auto.enabled, detail: `През ${state.auto.min}–${state.auto.max} мин, ${state.auto.from}–${state.auto.to} ч` } : null}
      />
      {/* The long form on its own beside the three short cards, so none of them stretches across an empty screen. */}
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <div className="min-w-0 space-y-6">
          <FbExtensionCard token={fbExtensionToken()} latest={extension.version} />
          <section id="fb-share" className="scroll-mt-24 rounded-card bg-paper p-5 shadow-soft sm:p-6">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
              <FacebookIcon className="h-5 w-5 text-forest" />
              Публикуване на продукти в групата
            </h2>
            <p className="mt-1 text-sm text-ink-soft">
              Бутонът „Публикувай в групата“ при всеки продукт (в админа и на страницата му в магазина) пуска пост със снимката, описанието, цената и линка към сайта. Пише го разширението, от профила, с който е влязъл
              във Facebook този Chrome. Скритите продукти не се публикуват.
            </p>
            <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-ink-soft">
              <li>Разширението проверява за нови постове всяка минута и веднага, щом натиснеш бутона в този Chrome. Отваря групата в малък прозорец и го затваря след поста.</li>
              <li>Между два поста изчаква поне {FB_SHARE_LIMITS.gapMinutes} минути. Ако добавиш много продукти наведнъж, те излизат един по един.</li>
              <li>Пост, който чака повече от {FB_SHARE_LIMITS.maxWaitHours} часа (Chrome с разширението е бил затворен), се отказва сам, за да не излезе след дни.</li>
              <li>Ако в полето за нов пост в групата вече има започнат текст, разширението не го пипа и отбелязва поста като неуспешен.</li>
            </ul>
          </section>
          <FbAutoReplyForm text={reply.text} pauseSeconds={FB_REPLY_LIMITS.pauseMs / 1000} perRun={FB_REPLY_LIMITS.perRun} maxAgeHours={FB_REPLY_LIMITS.maxAgeHours} />
        </div>
        <div className="min-w-0">
          <FbOrdersForm message={orderSettings.message} postMessage={orderSettings.postMessage} periods={orderSettings.periods} skipWords={orderSettings.skipWords} />
        </div>
      </div>
      </div>
    </>
  );
}

export default function Page({ searchParams }: PageProps<"/admin/facebook">) {
  return (
    <Suspense fallback={<AdminSkeleton />}>
      <AdminFacebook searchParams={searchParams} />
    </Suspense>
  );
}

