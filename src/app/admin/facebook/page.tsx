import { AlertTriangle, CheckCircle2, CircleSlash, ExternalLink, Hand, MessageCircle, PencilLine, RefreshCw, Timer, XCircle } from "lucide-react";
import { FacebookIcon } from "@/components/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/admin/AutoRefresh";
import { AdminSkeleton, PageTitle, Panel, td, th } from "@/components/admin/bits";
import { Columns, StatTile } from "@/components/admin/charts";
import { FbAutoReplyForm } from "@/components/admin/FbAutoReplyForm";
import { FbExtensionCard } from "@/components/admin/FbExtensionCard";
import { FbHandProductForm } from "@/components/admin/FbHandProductForm";
import { FbStatedPricesButton } from "@/components/admin/FbStatedPricesButton";
import { FbArrivalForm, FbSupplyForm } from "@/components/admin/FbSupplyForms";
import { FbOrdersForm } from "@/components/admin/FbOrdersForm";
import { FbOutboxMarker } from "@/components/admin/FbOutboxMarker";
import { FbShareList } from "@/components/admin/FbShareList";
import { FbShareMarker } from "@/components/admin/FbShareMarker";
import { FbSwitches } from "@/components/admin/FbSwitches";
import { FB_SHARE_LIMITS, getFbShareSettings, recentFbShares } from "@/lib/fb-share";
import { FbReviewItem } from "@/components/admin/FbReviewItem";
import { requireAdmin } from "@/lib/auth";
import { fbExtensionToken } from "@/lib/fb-ingest";
import { ago, FB_PERIODS, fbDashboard, fbHealth, type FbPeriodId, runProblem } from "@/lib/fb-monitor";
import { fbMessageError, getFbOrderSettings, postFormValues, postHasPrice, postPriceText, priceWaitsInText } from "@/lib/fb-orders";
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
  "no-focus": "прозорецът на скрипта остана зад друг прозорец",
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

/**
 * A post in "Постове": its name and the badge for what it needs, its product and price, links, and for one without a
 * product from the site the form to name and price it. The same in the table (computer) and in the cards (phone).
 */
function PostInfo({ post: p, look, toCheck }: { post: DashboardPost; look: Attention | null; toCheck: number }) {
  return (
    <>
      <Link href={`/admin/facebook/${p.id}`} className="break-words font-semibold hover:text-forest">
        {p.productName}
      </Link>
      {look && (
        <span className={`ml-2 inline-block rounded-full px-2 py-0.5 align-middle text-[0.7rem] font-bold ${ATTENTION[look].badge}`}>
          {look === "price" ? "въведи цена" : `${toCheck} ${toCheck === 1 ? "коментар чака" : "коментара чакат"} теб`}
        </span>
      )}
      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-soft">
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
    </>
  );
}

async function AdminFacebook({ searchParams }: Pick<PageProps<"/admin/facebook">, "searchParams">) {
  await requireAdmin();
  const asked = String((await searchParams).period ?? "");
  const period: FbPeriodId = FB_PERIODS.some((p) => p.id === asked) ? (asked as FbPeriodId) : "7";
  const [data, reply, orderSettings, shareSettings, shares] = await Promise.all([fbDashboard(period), getFbReplySettings(), getFbOrderSettings(), getFbShareSettings(), recentFbShares()]);
  const { now, state, lastRun, stats } = data;
  const failedMessages = data.openMessages.filter((m) => m.message.status === "failed").length;
  const waitingMessages = data.openMessages.filter((m) => m.message.status === "pending").length;
  const health = fbHealth({ state, lastRun, latestVersion: extension.version, failedMessages, waitingMessages, now });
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

  return (
    <>
      <AutoRefresh seconds={60} />
      <PageTitle
        title="Поръчки от Facebook"
        sub="Какво е събрал скриптът от групата, колко да се поръча и кои коментари чакат човек."
        action={
          <nav aria-label="Период" className="flex rounded-full bg-paper p-1 shadow-soft">
            {FB_PERIODS.map((p) => (
              <Link
                key={p.id}
                href={p.id === "7" ? "/admin/facebook" : `/admin/facebook?period=${p.id}`}
                aria-current={p.id === period ? "page" : undefined}
                className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${p.id === period ? "bg-forest text-cream" : "text-ink-soft hover:text-ink"}`}
              >
                {p.label}
              </Link>
            ))}
          </nav>
        }
      />
      <FbOutboxMarker pending={waitingMessages} />
      <FbShareMarker stamp={shares.find((r) => r.share.status === "pending")?.share.id ?? null} />

      {/* Is the script all right? */}
      <section className={`mb-6 rounded-card p-5 shadow-soft sm:p-6 ${style.box}`} aria-label="Състояние на скрипта">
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
        <dl className="mt-5 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 xl:grid-cols-4">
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
      </section>

      <FbSwitches
        values={{ orders: orderSettings.auto, overStock: orderSettings.overStock, reply: reply.enabled, share: shareSettings.auto }}
        collecting={state ? { on: state.auto.enabled, detail: `През ${state.auto.min}–${state.auto.max} мин, ${state.auto.from}–${state.auto.to} ч` } : null}
      />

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
        <StatTile label="Отговори под коментари" value={String(stats.replied)} hint={reply.enabled ? "„Записвам си“ от скрипта или отговор на ръка" : "Автоматичният отговор е изключен"} />
        <StatTile label="Готови за взимане" value={String(stats.readyOrders)} hint={`${plural(stats.messages.sent, "съобщение изпратено", "съобщения изпратени")} в чата${stats.messages.failed > 0 ? ` · ${stats.messages.failed} неуспешни` : ""}`} />
        <StatTile label="Постове, които скриптът следи" value={String(data.posts.filter((p) => !p.closedAt).length)} hint={`${data.posts.filter((p) => p.closedAt).length} спрени · следи пост 14 дни`} />
        <StatTile label="Пропуснати от човек" value={String(stats.dismissed)} hint="Коментари, отметнати като „не е поръчка“" />
      </ul>

      {/* Two stacks side by side, so a short panel leaves no hole next to a tall one: the wide tables left, the lists right. On a narrow screen one column, in the order of the numbers. */}
      <div className="grid items-start gap-6 xl:grid-cols-[1.35fr_1fr]">
        <div className="contents min-w-0 xl:flex xl:flex-col xl:gap-6">
        {/* How much of each product people asked for */}
        <Panel className="min-w-0 max-xl:order-2">
          <div className="px-5 pt-5">
            <h2 className="font-display text-lg font-semibold">Колко да се поръча</h2>
            <p className="mt-1 text-sm text-ink-soft">
              Бройките от отворените поръчки от групата, които още не са поръчани от доставчика: общо {demandTotal} бр. Като поръчаш, натисни „Поръчах“ и броенето започва отначало.
            </p>
          </div>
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
          <p className="border-t border-line px-5 py-3 text-xs text-ink-soft">
            „За поръчка“ чакат да ги поръчаш от доставчика (по реда на коментарите). „На път“ са поръчани и чакат да пристигнат. „В магазина“ са за поръчки, които още не са взети. „Чакат проверка“ са
            коментари, които още не са в поръчка. „В магазина са“ отбелязва, че бройките вече са тук, без да ги поръчваш.
          </p>
        </Panel>

        {/* The posts the script walks through */}
        <Panel className="min-w-0 max-xl:order-4">
          <div className="px-5 pt-5">
            <h2 className="font-display text-lg font-semibold">Постове</h2>
            <p className="mt-1 text-sm text-ink-soft">
              Всеки пост, който скриптът е обходил, с продукта му и какво е станало с коментарите. Пост без продукт от сайта прави поръчките сам със заглавието си като име на продукта и с цената, написана в него; тук може да смениш името и цената.
              {data.periods.length > 0 && (
                <>
                  {" "}
                  Събира от постове, публикувани <span className="font-semibold text-ink">{data.periods.map(collectDays).join("; ")}</span>; останалите подминава.
                </>
              )}
            </p>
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
          {data.posts.length === 0 ? (
            <p className="px-5 py-10 text-center text-ink-soft">Скриптът още не е прочел нито един пост.</p>
          ) : (
            <>
            {/* On a phone: a card per post, its numbers in a row and its form full width. */}
            <ul className="mt-3 divide-y divide-line border-t border-line md:hidden">
              {data.posts.map((p) => {
                const toCheck = p.pending + p.unclear;
                const look = attentionOf(p);
                return (
                  <li key={p.id} className={`px-5 py-4 ${look ? `${ATTENTION[look].row} ${ATTENTION[look].bar}` : ""}`}>
                    <PostInfo post={p} look={look} toCheck={toCheck} />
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
            <div className="mt-2 hidden max-h-[60rem] overflow-auto p-1 md:block">
              <table className="w-full min-w-[36rem] text-[0.95rem]">
                <thead className="sticky top-0 z-10 bg-paper">
                  <tr>
                    <th className={th}>Продукт в поста</th>
                    <th className={`${th} text-right`}>Коментари</th>
                    <th className={`${th} text-right`}>Поръчки</th>
                    <th className={`${th} text-right`}>За проверка</th>
                    <th className={`${th} text-right`}>Четен</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.posts.map((p) => {
                    const toCheck = p.pending + p.unclear;
                    const look = attentionOf(p);
                    return (
                      <tr key={p.id} className={`transition ${look ? ATTENTION[look].row : "hover:bg-sand/60"}`}>
                        <td className={`${td} ${look ? ATTENTION[look].bar : ""}`}>
                          <PostInfo post={p} look={look} toCheck={toCheck} />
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
        </Panel>
        </div>

        <div className="contents min-w-0 xl:flex xl:flex-col xl:gap-6">
        {/* Comments a person should look at */}
        <Panel className="min-w-0 max-xl:order-1">
          <div className="px-5 pt-5">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
              <Hand className="h-5 w-5 text-forest" aria-hidden />
              За проверка
              {data.review.length > 0 && <span className="rounded-full bg-sun/60 px-2.5 py-0.5 text-sm font-bold tabular-nums">{data.review.length}</span>}
            </h2>
            <p className="mt-1 text-sm text-ink-soft">Коментари, които скриптът не е сложил сам в поръчка. Виж какво пише и реши: добави го към поръчката на човека с нужния брой, или го отметни.</p>
          </div>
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

        {/* Goods ordered from the supplier and on their way */}
        <Panel className="min-w-0 max-xl:order-3">
          <div className="px-5 pt-5">
            <h2 className="font-display text-lg font-semibold">На път</h2>
            <p className="mt-1 text-sm text-ink-soft">
              Поръчаното от доставчика. Като пристигне, натисни „Пристигна“ с бройката, която реално е дошла: поръчките, на които вече е дошло всичко, стават „Готова за взимане“ и клиентите получават
              съобщение. Ако е дошло по-малко, първи получават писалите първи, а останалите пак чакат поръчка.
            </p>
          </div>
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

          <Panel className="min-w-0 p-5 max-xl:order-5">
            <h2 className="font-display text-lg font-semibold">Коментари по дни</h2>
            <p className="mb-4 mt-1 text-sm text-ink-soft">Последните 14 дни. Посочи колона, за да видиш колко от коментарите са станали поръчки.</p>
            <Columns
              height="h-36"
              points={data.days.map((d) => ({
                key: d.day,
                label: `${Number(d.day.slice(8))}.${Number(d.day.slice(5, 7))}`,
                value: d.comments,
                tip: `${plural(d.comments, "коментар", "коментара")}, ${plural(d.ordered, "поръчка", "поръчки")}`,
              }))}
            />
          </Panel>

          {/* What the script did, run by run */}
          <Panel className="min-w-0 max-xl:order-5">
            <h2 className="flex items-center gap-2 px-5 pt-5 font-display text-lg font-semibold">
              <RefreshCw className="h-5 w-5 text-forest" aria-hidden />
              Дневник на скрипта
            </h2>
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

          {data.openMessages.length > 0 && (
            <Panel className="min-w-0 max-xl:order-5">
              <h2 className="flex items-center gap-2 px-5 pt-5 font-display text-lg font-semibold">
                <MessageCircle className="h-5 w-5 text-forest" aria-hidden />
                Съобщения до клиенти
              </h2>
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
            </Panel>
          )}

          {shares.length > 0 && (
            <Panel className="min-w-0 max-xl:order-5">
              <h2 className="flex items-center gap-2 px-5 pt-5 font-display text-lg font-semibold">
                <FacebookIcon className="h-5 w-5 text-forest" />
                Постове на продукти в групата
              </h2>
              <div className="mt-2 border-t border-line px-5">
                <FbShareList rows={shares} />
              </div>
            </Panel>
          )}
        </div>
      </div>

      <h2 className="mb-4 mt-10 font-display text-xl font-semibold">Настройки и инсталация</h2>
      {/* The long form on its own beside the three short cards, so none of them stretches across an empty screen. */}
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <div className="min-w-0 space-y-6">
          <FbExtensionCard token={fbExtensionToken()} latest={extension.version} />
          <section className="rounded-card bg-paper p-5 shadow-soft sm:p-6">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
              <FacebookIcon className="h-5 w-5 text-forest" />
              Публикуване на продукти в групата
            </h2>
            <p className="mt-1 text-sm text-ink-soft">
              Бутонът „Публикувай в групата“ при всеки продукт (в админа и на страницата му в магазина) пуска пост със снимката, описанието, цената и линка към сайта. Пише го разширението, от профила, с който е влязъл
              във Facebook този Chrome. Скритите продукти не се публикуват.
            </p>
            <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-ink-soft">
              <li>Разширението проверява за нови постове на всеки 5 минути и веднага, щом натиснеш бутона в този Chrome. Отваря групата в малък прозорец и го затваря след поста.</li>
              <li>Между два поста изчаква поне {FB_SHARE_LIMITS.gapMinutes} минути. Ако добавиш много продукти наведнъж, те излизат един по един.</li>
              <li>Пост, който чака повече от {FB_SHARE_LIMITS.maxWaitHours} часа (Chrome с разширението е бил затворен), се отказва сам, за да не излезе след дни.</li>
              <li>Ако в полето за нов пост в групата вече има започнат текст, разширението не го пипа и отбелязва поста като неуспешен.</li>
            </ul>
          </section>
          <FbAutoReplyForm text={reply.text} pauseSeconds={FB_REPLY_LIMITS.pauseMs / 1000} perRun={FB_REPLY_LIMITS.perRun} maxAgeHours={FB_REPLY_LIMITS.maxAgeHours} />
        </div>
        <div className="min-w-0">
          <FbOrdersForm message={orderSettings.message} periods={orderSettings.periods} />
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
