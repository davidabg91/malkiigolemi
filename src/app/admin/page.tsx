import { and, desc, eq, ne, not, notInArray, sql } from "drizzle-orm";
import { Euro, Mail, Package, ReceiptText } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { AdminSkeleton, PageTitle, Panel, td, th } from "@/components/admin/bits";
import { FlagBadge } from "@/components/admin/Flag";
import { FacebookTag } from "@/components/admin/OrderBits";
import { StatusPill } from "@/components/StatusPill";
import { db } from "@/db";
import { orders, products } from "@/db/schema";
import { MailSamples, MailTest } from "@/components/admin/MailTest";
import { site } from "@/lib/site";
import { mailConfigured, mailSender } from "@/lib/mail";
import { requireAdmin } from "@/lib/auth";
import { findFlag, getFlagIndex } from "@/lib/flags";
import { awaitingPaymentSql, shownStatus } from "@/lib/stripe";
import { dayMonth, formatDate, formatPrice } from "@/lib/format";
import { nextLetterDay } from "@/lib/letter-plan";
import { letterStats, getLetterSettings } from "@/lib/letters";

async function AdminDashboard() {
  const session = await requireAdmin();

  const [[stats], [catalog], recent, flags, letter, letters] = await Promise.all([
    db
      .select({
        fresh: sql<number>`coalesce(sum(case when ${orders.status} = 'new' and ${orders.source} <> 'facebook' then 1 else 0 end), 0)`,
        count: sql<number>`count(*)`,
        revenue: sql<number>`coalesce(sum(${orders.total}), 0)`,
      })
      .from(orders)
      .where(and(notInArray(orders.status, ["cancelled", "merged"]), not(awaitingPaymentSql()))),
    db
      .select({
        total: sql<number>`count(*)`,
      })
      .from(products)
      .where(eq(products.active, true)),
    db.select().from(orders).where(ne(orders.status, "merged")).orderBy(desc(orders.createdAt)).limit(8),
    getFlagIndex(),
    getLetterSettings(),
    letterStats(),
  ]);
  const lastLetter = letters.find((l) => l.sent > 0);

  const cards = [
    { label: "Нови поръчки от сайта", value: String(stats.fresh), icon: ReceiptText, href: "/admin/porachki?status=new", accent: stats.fresh > 0 },
    { label: "Оборот (без отказани)", value: formatPrice(stats.revenue), icon: Euro, href: "/admin/porachki" },
    { label: "Активни продукти", value: String(catalog.total), icon: Package, href: "/admin/produkti" },
  ];

  return (
    <>
      <PageTitle title="Табло" sub={`Общо ${stats.count} поръчки досега.`} />

      <ul className="grid gap-4 sm:grid-cols-3">
        {cards.map(({ label, value, icon: Icon, href, accent }) => (
          <li key={label}>
            <Link href={href} className={`block rounded-card p-5 shadow-soft transition hover:shadow-lift ${accent ? "bg-lime" : "bg-paper"}`}>
              <span className={`grid h-11 w-11 place-items-center rounded-2xl ${accent ? "bg-ink text-lime" : "bg-sand text-forest"}`}>
                <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden />
              </span>
              <p className="mt-4 text-sm text-ink-soft">{label}</p>
              <p className="mt-1 text-3xl font-bold tabular-nums">{value}</p>
            </Link>
          </li>
        ))}
      </ul>

      <div className="mt-8 grid items-start gap-6 xl:grid-cols-[1.7fr_1fr]">
        <Panel>
          <div className="flex items-center justify-between px-5 pt-5">
            <h2 className="font-display text-lg font-semibold">Последни поръчки</h2>
            <Link href="/admin/porachki" className="text-sm font-semibold text-forest hover:underline">
              Всички
            </Link>
          </div>
          {recent.length === 0 ? (
            <p className="px-5 py-10 text-center text-ink-soft">Още няма поръчки.</p>
          ) : (
            <div className="overflow-x-auto p-1">
              <table className="w-full min-w-[34rem] text-[0.95rem]">
                <thead>
                  <tr>
                    <th className={th}>Номер</th>
                    <th className={th}>Клиент</th>
                    <th className={th}>Статус</th>
                    <th className={`${th} text-right`}>Сума</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {recent.map((o) => (
                    <tr key={o.id} className="transition hover:bg-sand/60">
                      <td className={td}>
                        <Link href={`/admin/porachki/${o.id}`} className="font-semibold hover:text-forest">
                          {o.number}
                        </Link>
                        <p className="text-xs text-ink-soft">
                          {formatDate(o.createdAt)}
                          {o.source === "facebook" && <FacebookTag />}
                        </p>
                      </td>
                      <td className={td}>
                        {o.name}
                        {findFlag(flags, { userId: o.userId, email: o.email, phone: o.phone }) && <FlagBadge className="ml-2 align-middle" />}
                      </td>
                      <td className={td}>
                        <StatusPill status={shownStatus(o)} delivery={o.delivery} />
                      </td>
                      <td className={`${td} text-right font-semibold tabular-nums`}>{formatPrice(o.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <div className="space-y-6">
          <Link href="/admin/pismo" className="flex items-start gap-4 rounded-card bg-paper p-5 shadow-soft transition hover:shadow-lift">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-sand text-forest">
              <Mail className="h-5 w-5" strokeWidth={1.75} aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block font-display text-lg font-semibold">Седмично писмо</span>
              <span className="mt-0.5 block text-sm text-ink-soft">
                {letter.enabled ? `Включено. Следващото е на ${dayMonth(nextLetterDay(new Date(), letter.enabledAt, letters[0]?.day ?? null))}.` : "Спряно. Виж как изглежда и го включи."}
                {lastLetter && ` Последното: ${lastLetter.sent} писма, ${lastLetter.orders} ${lastLetter.orders === 1 ? "поръчка" : "поръчки"}.`}
              </span>
            </span>
          </Link>
          <Panel className="p-5">
            <h2 className="font-display text-lg font-semibold">Имейли</h2>
            <MailTest configured={mailConfigured()} from={mailSender()} to={site.email} />
            {mailConfigured() && <MailSamples defaultTo={session.email} />}
          </Panel>
        </div>
      </div>
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<AdminSkeleton />}>
      <AdminDashboard />
    </Suspense>
  );
}
