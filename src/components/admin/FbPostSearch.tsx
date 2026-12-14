"use client";

import { Loader2, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState, useTransition } from "react";

const PAGE = "/admin/facebook?tab=posts";
/** After the last letter, so a word being typed is searched once. */
const PAUSE_MS = 350;

/**
 * The search of Админ → От Facebook → Постове, in the manner of the one on an iPhone: a large frosted pill, the results
 * follow the typing, a round „x“ empties it and „Отказ“ slides in next to it. Without JavaScript it is an ordinary form.
 */
export function FbPostSearch({ q }: { q: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(q);
  const [shown, setShown] = useState(q);
  const [focused, setFocused] = useState(false);
  const [pending, start] = useTransition();

  // The address changed from elsewhere (back, another tab of the page): the field follows, unless somebody is typing in it.
  if (q !== shown) {
    setShown(q);
    if (!focused) setText(q);
  }

  const go = (value: string) => {
    const words = value.trim();
    if (words === q) return;
    start(() => router.replace(words ? `${PAGE}&q=${encodeURIComponent(words)}` : PAGE, { scroll: false }));
  };

  // The latest `go` for the timer, so a page that came in meanwhile does not start the wait again.
  const search = useRef(go);
  useEffect(() => {
    search.current = go;
  });
  useEffect(() => {
    const timer = window.setTimeout(() => focused && search.current(text), PAUSE_MS);
    return () => window.clearTimeout(timer);
  }, [text, focused]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    go(text);
    // On a phone the keyboard goes away and the results are in sight.
    input.current?.blur();
  };
  const empty = () => {
    setText("");
    go("");
  };
  const open = focused || text !== "";

  return (
    <form
      action="/admin/facebook"
      role="search"
      onSubmit={submit}
      className="relative overflow-hidden rounded-[1.75rem] bg-[linear-gradient(120deg,#d9eaff_0%,#e6e4ff_52%,#fbe3f1_100%)] p-2.5 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.7),0_14px_30px_-18px_rgb(48_84_190/0.55)] sm:p-3"
    >
      <input type="hidden" name="tab" value="posts" />
      <label htmlFor="fb-posts-q" className="sr-only">
        Търсене в постовете
      </label>
      <div className="flex items-center">
        <div
          className={`flex h-14 min-w-0 flex-1 items-center gap-3 rounded-full bg-white/75 pl-2 pr-2 backdrop-blur-xl transition duration-300 ${
            focused ? "bg-white shadow-[0_0_0_4px_rgb(0_122_255/0.22),0_10px_24px_-12px_rgb(0_80_200/0.5)]" : "shadow-[inset_0_1px_0_#fff,0_1px_2px_rgb(0_0_0/0.08),0_8px_18px_-12px_rgb(0_0_0/0.35)]"
          }`}
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[linear-gradient(180deg,#3d9bff,#0064e0)] text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.45),0_4px_10px_-4px_rgb(0_100_224/0.8)]" aria-hidden>
            {pending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Search className="h-5 w-5" strokeWidth={2.6} />}
          </span>
          <input
            ref={input}
            id="fb-posts-q"
            name="q"
            type="search"
            enterKeyHint="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyDown={(e) => e.key === "Escape" && (empty(), input.current?.blur())}
            maxLength={100}
            placeholder="Търси в постовете"
            autoComplete="off"
            className="h-full min-w-0 flex-1 appearance-none bg-transparent text-[1.0625rem] font-medium text-ink caret-[#007aff] outline-none placeholder:font-normal placeholder:text-[#5f6672] [&::-webkit-search-cancel-button]:hidden"
          />
          {text !== "" && (
            <button
              type="button"
              aria-label="Изчисти търсенето"
              // The field keeps the cursor: another word can be typed at once.
              onMouseDown={(e) => e.preventDefault()}
              onClick={empty}
              className="grid h-11 w-10 shrink-0 place-items-center rounded-full"
            >
              <span className="grid h-6 w-6 place-items-center rounded-full bg-[#7c828d] text-white transition hover:bg-ink">
                <X className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />
              </span>
            </button>
          )}
        </div>
        <button
          type="button"
          tabIndex={open ? 0 : -1}
          aria-hidden={!open}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            empty();
            input.current?.blur();
          }}
          className={`h-11 shrink-0 overflow-hidden whitespace-nowrap text-center text-[1.0625rem] font-semibold text-[#0058c7] transition-all duration-300 ease-out motion-reduce:transition-none ${open ? "w-[4.75rem] opacity-100" : "w-0 opacity-0"}`}
        >
          Отказ
        </button>
      </div>
    </form>
  );
}
