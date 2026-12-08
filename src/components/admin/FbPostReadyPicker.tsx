"use client";

import { CheckCircle2, Loader2, MessageCircle, PackageCheck } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { notifyPostPeople } from "@/actions/facebook";

const when = new Intl.DateTimeFormat("bg-BG", { timeZone: "Europe/Sofia", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });

export type ReadyPerson = {
  orderId: number;
  number: string;
  name: string;
  /** Pieces of the post's product in the order. */
  qty: number;
  /** Other products of the order that are not in the shop yet. */
  othersWaiting: number;
  /** "write": gets a message; "courier": goes by courier, only marked as arrived; "noProfile": nobody to write to, only marked. */
  kind: "write" | "courier" | "noProfile";
  /** The product is marked as arrived in the order. */
  arrived: boolean;
  /** When the person was written to about it. */
  notifiedAt: number | null;
};

/**
 * Админ → От Facebook → a post: the people with the post's product in an open order, each with a tick. „Пиши на
 * избраните“ marks the product as arrived for the ticked ones and writes to them that it can be collected; the rest
 * keep waiting (their goods have not come) and can be written to another day. People already written to, and orders
 * with nothing left to do, have no tick.
 */
export function FbPostReadyPicker({ postId, name, people }: { postId: number; name: string; people: ReadyPerson[] }) {
  const open = (p: ReadyPerson) => (p.kind === "write" ? p.notifiedAt == null : !p.arrived);
  const [picked, setPicked] = useState<Set<number>>(() => new Set());
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const choosable = people.filter(open);
  const chosen = choosable.filter((p) => picked.has(p.orderId));
  const toWrite = chosen.filter((p) => p.kind === "write").length;
  const toggle = (id: number) =>
    setPicked((all) => {
      const next = new Set(all);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const send = () => {
    setAsking(false);
    start(async () => {
      const result = await notifyPostPeople(
        postId,
        chosen.map((p) => p.orderId),
      );
      setDone(result.message);
      setPicked(new Set());
    });
  };

  return (
    <section className="mb-6 rounded-card bg-paper shadow-soft" aria-label="На кого да се пише">
      <div className="px-5 pt-5 sm:px-6">
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
          <MessageCircle className="h-5 w-5 shrink-0 text-forest" aria-hidden />
          Пиши, че е за взимане
        </h2>
        <p className="mt-2 max-w-3xl text-[0.95rem]">
          Сложи отметка на хората, за които „{name}“ вече е в магазина, и натисни „Пиши на избраните“. За тях продуктът се отбелязва като пристигнал и ботът им пише в чата във Facebook. Хората без отметка продължават да
          чакат и може да им пишеш друг ден.
        </p>
      </div>

      {people.length === 0 ? (
        <p className="px-5 py-8 text-center text-ink-soft">Няма отворени поръчки с продукта от този пост.</p>
      ) : (
        <>
          {choosable.length > 1 && (
            <p className="mt-3 flex flex-wrap gap-2 px-5 sm:px-6">
              <button type="button" onClick={() => setPicked(new Set(choosable.map((p) => p.orderId)))} className="inline-flex min-h-9 items-center rounded-full border border-line bg-paper px-3.5 text-xs font-semibold hover:border-ink">
                Избери всички ({choosable.length})
              </button>
              <button type="button" onClick={() => setPicked(new Set())} className="inline-flex min-h-9 items-center rounded-full border border-line bg-paper px-3.5 text-xs font-semibold hover:border-ink">
                Махни отметките
              </button>
            </p>
          )}
          <ul className="mt-3 divide-y divide-line border-t border-line">
            {people.map((p) => {
              const can = open(p);
              return (
                <li key={p.orderId}>
                  <label className={`flex items-start gap-3 px-5 py-3 sm:px-6 ${can ? "cursor-pointer hover:bg-sand/40" : ""} ${picked.has(p.orderId) ? "bg-lime/25" : ""}`}>
                    {can ? (
                      <input type="checkbox" checked={picked.has(p.orderId)} onChange={() => toggle(p.orderId)} disabled={pending} className="mt-0.5 h-5 w-5 shrink-0 accent-[#33484b]" />
                    ) : (
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#1f8a4c]" aria-hidden />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold">{p.name}</span> <span className="text-sm text-ink-soft">· {p.qty} бр</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-soft">
                        <Link href={`/admin/porachki/${p.orderId}`} className="font-semibold text-forest hover:underline">
                          {p.number}
                        </Link>
                        {p.notifiedAt != null ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#cdebd3] px-2 py-0.5 font-semibold text-[#0f3d26]">
                            <MessageCircle className="h-3 w-3" aria-hidden />
                            писано на {when.format(p.notifiedAt)}
                          </span>
                        ) : p.arrived ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-sand px-2 py-0.5 font-semibold text-ink">
                            <PackageCheck className="h-3 w-3" aria-hidden />в магазина, не е писано
                          </span>
                        ) : (
                          <span className="rounded-full bg-sand px-2 py-0.5 font-semibold text-ink">още не е пристигнал</span>
                        )}
                        {p.kind === "courier" && <span className="rounded-full bg-sand px-2 py-0.5 font-semibold text-ink">с куриер: само се отбелязва, без съобщение</span>}
                        {p.kind === "noProfile" && <span className="rounded-full bg-sun/50 px-2 py-0.5 font-semibold text-ink">няма профил във Facebook: обади се</span>}
                        {p.kind === "write" && p.notifiedAt == null && (
                          <span>{p.othersWaiting > 0 ? `поръчката чака и ${p.othersWaiting} бр други продукти: ще получи кратко съобщение` : "това е всичко в поръчката: става „Готова за взимане“"}</span>
                        )}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>

          <div className="border-t border-line px-5 py-4 sm:px-6">
            {!asking ? (
              <button
                type="button"
                onClick={() => setAsking(true)}
                disabled={pending || chosen.length === 0}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-forest px-5 font-semibold text-cream transition hover:opacity-90 disabled:opacity-50"
              >
                {pending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <MessageCircle className="h-5 w-5" aria-hidden />}
                {chosen.length === 0 ? (choosable.length === 0 ? "На всички е писано" : "Избери на кого да се пише") : `Пиши на избраните (${chosen.length})`}
              </button>
            ) : (
              <div className="max-w-xl rounded-2xl bg-sun/30 p-3 text-sm ring-1 ring-sun">
                <p>
                  <span className="font-semibold">„{name}“ е в магазина за {chosen.length === 1 ? "избрания човек" : `избраните ${chosen.length} души`}?</span> Продуктът се отбелязва като пристигнал в техните поръчки
                  {toWrite > 0 ? ` и ботът пише на ${toWrite === 1 ? "1 човек" : `${toWrite} души`} във Facebook` : ""}. Изпратено съобщение не може да се върне.
                </p>
                <p className="mt-2 flex flex-wrap gap-2">
                  <button type="button" onClick={send} className="inline-flex min-h-9 items-center rounded-full bg-forest px-4 py-1 text-xs font-semibold text-cream hover:opacity-90">
                    Да, пиши им
                  </button>
                  <button type="button" onClick={() => setAsking(false)} className="inline-flex min-h-9 items-center rounded-full border border-line bg-paper px-4 py-1 text-xs font-semibold hover:border-ink">
                    Отказ
                  </button>
                </p>
              </div>
            )}
            {done && !pending && (
              <p role="status" className="mt-2 max-w-2xl text-sm font-medium">
                {done}
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
