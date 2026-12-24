"use client";

import { CircleCheck, Loader2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { leaveLetters, returnToLetters } from "@/actions/unsubscribe";
import { btn } from "@/components/ui";
import { site } from "@/lib/site";

type Now = "leaving" | "out" | "in" | "failed";

/**
 * Behind the „Отпиши се“ link of the weekly letter: opening the page is the one click, so it unsubscribes by itself. The
 * browser does it and not the server, so a program that only fetches the page changes nothing.
 */
export function Unsubscribe({ token, already }: { token: string; already: boolean }) {
  const [now, setNow] = useState<Now>(already ? "out" : "leaving");
  const [pending, start] = useTransition();
  const begun = useRef(already);
  /** They said „Запиши ме пак“ here: opening the page again must not undo it. */
  const kept = `mg-letter-${token}`;

  const leave = () =>
    start(async () => {
      const ok = await leaveLetters(token).catch(() => false);
      setNow(ok ? "out" : "failed");
    });

  useEffect(() => {
    if (begun.current) return;
    begun.current = true;
    start(async () => {
      let stays = false;
      try {
        stays = sessionStorage.getItem(kept) !== null;
      } catch {}
      if (stays) return setNow("in");
      const ok = await leaveLetters(token).catch(() => false);
      setNow(ok ? "out" : "failed");
    });
  }, [kept, token]);

  const back = () =>
    start(async () => {
      const ok = await returnToLetters(token).catch(() => false);
      if (!ok) return setNow("failed");
      try {
        sessionStorage.setItem(kept, "1");
      } catch {}
      setNow("in");
    });

  if (now === "leaving")
    return (
      <p role="status" className="flex items-center gap-3 text-lg font-semibold text-ink">
        <Loader2 className="h-6 w-6 animate-spin" aria-hidden /> Отписваме те…
      </p>
    );
  if (now === "failed")
    return (
      <div role="alert">
        <p className="text-lg font-semibold text-ink">Не успяхме да запишем промяната.</p>
        <p className="mt-2">
          Опитай отново или ни се обади на <a href={site.phoneHref} className="font-semibold text-ink underline underline-offset-2">{site.phone}</a>.
        </p>
        <button type="button" onClick={leave} disabled={pending} className={`${btn.primary} mt-5`}>
          Отпиши ме
        </button>
      </div>
    );
  return (
    <div role="status">
      <p className="flex items-center gap-3 text-lg font-semibold text-ink">
        <CircleCheck className="h-7 w-7 shrink-0 text-[#1f8a39]" aria-hidden />
        {now === "out" ? "Готово, отписахме те." : "Записахме те пак."}
      </p>
      <p className="mt-2">
        {now === "out"
          ? "Повече няма да получаваш седмичното писмо, дори да направиш нова поръчка. Писмата за самите поръчки ще продължат да идват."
          : "Ще получаваш седмичното писмо във вторник. Можеш да се откажеш по всяко време."}
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        <Link href="/" className={btn.primary}>
          Към магазина
        </Link>
        <button type="button" onClick={now === "out" ? back : leave} disabled={pending} className={btn.ghost}>
          {pending && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
          {now === "out" ? "Запиши ме пак" : "Отпиши ме"}
        </button>
      </div>
    </div>
  );
}
