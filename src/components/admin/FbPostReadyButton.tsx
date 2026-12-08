"use client";

import { CheckCircle2, Loader2, MessageCircle } from "lucide-react";
import { useState, useTransition } from "react";
import { notifyPostPeople } from "@/actions/facebook";

const day = new Intl.DateTimeFormat("bg-BG", { timeZone: "Europe/Sofia", day: "numeric", month: "numeric" });

/**
 * Админ → От Facebook → Постове, on a post: „Пиши на всички“. The product of the post is in the shop: every person
 * with it in an open order is written to that it can be collected, and each of their lines is marked as written
 * about. It asks first, because the messages cannot be taken back. Of the open orders with the product, `people` can
 * be written to, `written` of them were already (the last on `last`), and `todo` still have something for the button.
 */
export function FbPostReadyButton({ postId, name, people, written, todo, last }: { postId: number; name: string; people: number; written: number; todo: number; last: number | null }) {
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const left = Math.max(0, people - written);

  if (todo === 0 && written === 0) return null;

  const send = () => {
    setAsking(false);
    start(async () => {
      const result = await notifyPostPeople(postId);
      setDone(result.message);
    });
  };

  return (
    <div className="mt-2">
      <div className="flex flex-wrap items-center gap-2">
        {todo > 0 && !asking && (
          <button
            type="button"
            onClick={() => setAsking(true)}
            disabled={pending}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-forest px-3.5 py-1 text-xs font-semibold text-cream transition hover:opacity-90 disabled:opacity-60"
          >
            {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <MessageCircle className="h-3.5 w-3.5" aria-hidden />}
            Пиши на всички, че е за взимане
          </button>
        )}
        {written > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#cdebd3] px-2.5 py-1 text-xs font-semibold text-[#0f3d26]">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
            {left === 0 ? `Писано на всички (${written})` : `Писано на ${written} от ${people}`}
            {last != null && ` · ${day.format(last)}`}
          </span>
        )}
        {written === 0 && !asking && <span className="text-xs text-ink-soft">{todo === 1 ? "1 поръчка чака" : `${todo} поръчки чакат`} този продукт</span>}
      </div>
      {asking && (
        <div className="mt-1 max-w-xl rounded-2xl bg-sun/30 p-3 text-sm ring-1 ring-sun">
          <p>
            <span className="font-semibold">„{name}“ е в магазина?</span> Ботът ще отбележи продукта като пристигнал в {todo === 1 ? "1 поръчка" : `${todo} поръчки`} и ще пише на хората в чата им във Facebook, че могат да го
            вземат. Изпратено съобщение не може да се върне.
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
        <p role="status" className="mt-1 max-w-xl text-xs font-medium text-ink">
          {done}
        </p>
      )}
    </div>
  );
}
