import type { Metadata } from "next";
import { Suspense } from "react";
import { btn } from "@/components/ui";
import { Unsubscribe } from "@/components/Unsubscribe";
import { TRIAL_TOKEN } from "@/lib/letter-mail";
import { subscriptionOf } from "@/lib/letters";
import { site } from "@/lib/site";

// The address holds the reader's own key: it stays out of search engines and is not told to other sites.
export const metadata: Metadata = { title: "Отписване от седмичното писмо", robots: { index: false }, referrer: "no-referrer" };

type Props = PageProps<"/otpisvane/[token]">;

async function Answer({ params }: Props) {
  const { token } = await params;
  const now = token === TRIAL_TOKEN ? "in" : await subscriptionOf(token);
  if (!now)
    return (
      <>
        <p className="text-lg font-semibold text-ink">Тази връзка вече не важи.</p>
        <p className="mt-2">
          Пиши ни на <a href={`mailto:${site.email}`} className="font-semibold text-ink underline underline-offset-2">{site.email}</a> или се обади на{" "}
          <a href={site.phoneHref} className="font-semibold text-ink underline underline-offset-2">{site.phone}</a> и ще те отпишем веднага.
        </p>
      </>
    );
  return (
    <>
      {token === TRIAL_TOKEN && <p className="mb-5 rounded-2xl bg-lime px-4 py-3 text-sm text-ink">Това е пробно писмо: страницата изглежда така, но никой не е отписан.</p>}
      <Unsubscribe token={token} already={now === "out"} />
      <noscript>
        <form method="post" action={`/api/pismo/otpisvane/${token}`} className="mt-5">
          <button type="submit" className={btn.primary}>
            Отпиши ме
          </button>
        </form>
      </noscript>
    </>
  );
}

export default function Page({ params, searchParams }: Props) {
  return (
    <div className="container-shop max-w-xl py-10 sm:py-16">
      <h1 className="font-display text-3xl font-semibold leading-tight tracking-tight">Седмично писмо</h1>
      <div className="mt-6 min-h-52 rounded-card bg-paper p-6 leading-relaxed text-ink-soft shadow-soft sm:p-8">
        <Suspense fallback={<div className="h-32 animate-pulse rounded-2xl bg-sand" />}>
          <Answer params={params} searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
