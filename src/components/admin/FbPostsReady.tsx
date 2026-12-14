"use client";

import { Loader2, MessageCircle, X } from "lucide-react";
import { useState, useSyncExternalStore, useTransition } from "react";
import { notifyPostsPeople } from "@/actions/facebook";

/**
 * Админ → От Facebook → Постове: ticks on several posts and one button that writes to the people of all of them.
 * The ticked posts are kept for this browser tab, so one can be searched for and ticked, then another.
 */
const KEY = "fb-posts-ready";
const CHANGED = "fb-posts-ready-changed";

const read = () => {
  try {
    return sessionStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
};
const idsOf = (stored: string) => stored.split(",").map(Number).filter(Boolean);
const save = (ids: number[]) => {
  try {
    sessionStorage.setItem(KEY, ids.join(","));
  } catch {
    // Storage is blocked: nothing can be ticked, the button on each post still works.
  }
  window.dispatchEvent(new Event(CHANGED));
};
const subscribe = (changed: () => void) => {
  window.addEventListener(CHANGED, changed);
  return () => window.removeEventListener(CHANGED, changed);
};
const usePicked = () => idsOf(useSyncExternalStore(subscribe, read, () => ""));

/** The tick in front of a post whose product somebody still waits for. */
export function FbPostTick({ postId, name }: { postId: number; name: string }) {
  const picked = usePicked();
  const on = picked.includes(postId);
  return (
    <label className="-m-2.5 block cursor-pointer p-2.5">
      <input
        type="checkbox"
        checked={on}
        onChange={() => save(on ? picked.filter((id) => id !== postId) : [...picked, postId])}
        aria-label={`Отбележи „${name}“, за да пишеш на хората`}
        className="block h-5 w-5 cursor-pointer accent-[#33484b]"
      />
    </label>
  );
}

/** A post the button still has work in: the open orders with its product, and those of them whose person can be written to. */
export type ReadyPost = { id: number; name: string; orders: number[]; write: number[] };

const postsWord = (n: number) => (n === 1 ? "1 пост" : `${n} поста`);

/** The bar at the bottom of the screen while posts are ticked. It asks first: a message that went out cannot be taken back. */
export function FbPostsReadyBar({ posts }: { posts: ReadyPost[] }) {
  const ids = usePicked();
  // A post ticked earlier whose people were written to in the meantime is no longer among them.
  const chosen = posts.filter((p) => ids.includes(p.id));
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState<{ ok: boolean; message: string } | null>(null);

  if (chosen.length === 0 && !done) return null;

  // One person may wait for products of several posts: counted once, and written to once.
  const orders = new Set(chosen.flatMap((p) => p.orders)).size;
  const write = new Set(chosen.flatMap((p) => p.write)).size;
  const clear = () => {
    setAsking(false);
    save([]);
  };
  const send = () => {
    setAsking(false);
    start(async () => {
      try {
        const result = await notifyPostsPeople(chosen.map((p) => p.id));
        setDone(result);
        if (result.ok) save([]);
      } catch {
        setDone({ ok: false, message: "Нещо се обърка. Презареди страницата и виж при постовете на кого вече е писано." });
      }
    });
  };

  return (
    <section aria-label="Отбелязани постове" className="sticky bottom-3 z-20 mx-3 mb-3 rounded-2xl bg-ink px-4 py-3 text-sm text-cream shadow-soft">
      {chosen.length === 0 || (done && !asking && !pending && !done.ok) ? (
        <div className="flex items-start gap-3">
          <p role="status" className="min-w-0 flex-1 font-medium">
            {done?.message}
          </p>
          <button type="button" onClick={() => setDone(null)} aria-label="Затвори" className="-m-2 grid h-9 w-9 shrink-0 place-items-center rounded-full hover:bg-cream/10">
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      ) : asking ? (
        <>
          <p className="font-semibold">Продуктите от {chosen.length === 1 ? "този пост са" : `тези ${chosen.length} поста са`} в магазина?</p>
          <ul className="mt-2 max-h-40 list-disc space-y-0.5 overflow-y-auto pl-5">
            {chosen.map((p) => (
              <li key={p.id} className="break-words">
                {p.name} <span className="opacity-70">· {p.orders.length === 1 ? "1 поръчка" : `${p.orders.length} поръчки`}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2">
            Ботът ще ги отбележи като пристигнали в {orders === 1 ? "1 поръчка" : `${orders} поръчки`}
            {write > 0 ? ` и ще пише на ${write === 1 ? "1 човек" : `${write} души`} във Facebook. Който чака продукти от няколко поста, получава едно съобщение за всички` : ", без съобщения"}. Изпратено съобщение не може да се
            върне.
          </p>
          <p className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={send} className="inline-flex min-h-10 items-center rounded-full bg-lime px-5 font-semibold text-ink transition hover:bg-lime-deep">
              Да, пиши им
            </button>
            <button type="button" onClick={() => setAsking(false)} className="inline-flex min-h-10 items-center rounded-full border border-cream/30 px-5 font-semibold hover:border-cream">
              Отказ
            </button>
          </p>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="font-semibold">{chosen.length === 1 ? "Отбелязан" : "Отбелязани"}: {postsWord(chosen.length)}</span>
          <button
            type="button"
            onClick={() => {
              setDone(null);
              setAsking(true);
            }}
            disabled={pending}
            className="inline-flex min-h-10 items-center gap-2 rounded-full bg-lime px-5 font-semibold text-ink transition hover:bg-lime-deep disabled:opacity-60"
          >
            {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <MessageCircle className="h-4 w-4" aria-hidden />}
            Пиши, че е за взимане
          </button>
          <button type="button" onClick={clear} disabled={pending} className="inline-flex min-h-10 items-center font-semibold underline underline-offset-4">
            Махни отметките
          </button>
        </div>
      )}
    </section>
  );
}
