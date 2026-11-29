import { ArrowRight, Sparkles } from "lucide-react";
import Link from "next/link";

/** A snowy corner with a decorated tree and presents, drawn to sit in the banner's bottom-right corner. */
function Scene({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 320 200" className={className} aria-hidden>
      {/* Snow in the air */}
      <g fill="#fff">
        <circle cx="22" cy="34" r="2.2" opacity=".7" />
        <circle cx="68" cy="78" r="1.6" opacity=".55" />
        <circle cx="104" cy="26" r="2.6" opacity=".6" />
        <circle cx="140" cy="104" r="1.8" opacity=".5" />
        <circle cx="286" cy="40" r="2.4" opacity=".65" />
        <circle cx="300" cy="96" r="1.7" opacity=".5" />
        <circle cx="160" cy="52" r="1.5" opacity=".6" />
        <circle cx="44" cy="126" r="2" opacity=".45" />
      </g>
      {/* Hills */}
      <path d="M0 200c36-26 94-34 150-28 62 7 118-22 170-12v40z" fill="#fff" opacity=".3" />
      <path d="M40 200c30-22 92-30 150-22 50 7 92-6 130-2v24z" fill="#fff" />
      {/* Tree */}
      <rect x="208" y="150" width="14" height="26" rx="2" fill="#6d4423" />
      <path d="M160 160l55-62 55 62q-55 14-110 0z" fill="#1d6a43" />
      <path d="M172 126l43-52 43 52q-43 12-86 0z" fill="#237a4d" />
      <path d="M184 94l31-44 31 44q-31 10-62 0z" fill="#2a8b58" />
      {/* Snow on the branches */}
      <path d="M203 67l12-17 12 17q-4 5-8 1.5-4 4.5-8 0-4 3.5-8-1.5z" fill="#fff" />
      <path d="M187 109l9-11q5 6 11 2 6 5 12 0 6 5 12 0 5 4 9-2l3 4q-28 10-56 7z" fill="#fff" opacity=".92" />
      <path d="M176 141l8-10q6 7 13 2 7 6 14 0 7 6 14 0 7 6 14 0 6 4 10-2l5 6q-39 12-78 4z" fill="#fff" opacity=".92" />
      {/* Baubles */}
      <circle cx="204" cy="84" r="4" fill="#ffd45c" />
      <circle cx="228" cy="116" r="4.5" fill="#ff6b5e" />
      <circle cx="196" cy="118" r="3.6" fill="#7cc4ff" />
      <circle cx="240" cy="148" r="4.5" fill="#ffd45c" />
      <circle cx="186" cy="150" r="4" fill="#ff6b5e" />
      <circle cx="214" cy="146" r="3.6" fill="#7cc4ff" />
      {/* Star */}
      <path d="M215 30l4.7 9.6 10.6 1.5-7.7 7.5 1.800 10.5-9.400-5-9.400 5 1.800-10.5-7.7-7.5 10.6-1.5z" fill="#ffd45c" />
      {/* Presents */}
      <g>
        <rect x="252" y="146" width="44" height="34" rx="3" fill="#f4b93a" />
        <rect x="249" y="139" width="50" height="11" rx="3" fill="#ffcd57" />
        <rect x="270" y="139" width="8" height="41" fill="#b3202a" />
        <path d="M274 139c-10-12-20-4-11 2zM274 139c10-12 20-4 11 2z" fill="#b3202a" />
      </g>
      {/* On a phone the button stands where this one would be. */}
      <g className="hidden sm:block">
        <rect x="128" y="158" width="36" height="26" rx="3" fill="#fdfdfd" stroke="#e3e7ea" />
        <rect x="126" y="152" width="40" height="9" rx="3" fill="#fff" stroke="#e3e7ea" />
        <rect x="143" y="152" width="6" height="32" fill="#237a4d" />
        <path d="M146 152c-8-10-16-3-9 2zM146 152c8-10 16-3 9 2z" fill="#237a4d" />
      </g>
    </svg>
  );
}

/**
 * The home page's Christmas banner (Админ → Коледа). `orderByLabel` is the last day to order for delivery
 * before Christmas, when the shop has named one.
 */
export function ChristmasBanner({ href, orderByLabel }: { href: string; orderByLabel: string | null }) {
  return (
    <section aria-labelledby="xmas-heading" className="xmas-banner relative isolate overflow-hidden rounded-tile px-5 py-6 text-white shadow-soft sm:px-10 sm:py-9">
      <Scene className="pointer-events-none absolute -bottom-px -right-6 -z-10 h-[78%] w-auto sm:right-2 sm:h-[112%] lg:right-10" />
      <p className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[0.7rem] font-semibold uppercase tracking-[0.16em] backdrop-blur-sm">
        <Sparkles className="h-3.5 w-3.5" aria-hidden />
        Весела Коледа
      </p>
      <h2 id="xmas-heading" className="mt-3 max-w-[13ch] font-display text-[1.65rem] leading-[1.08] sm:max-w-none sm:text-4xl">
        Коледни подаръци за малки и големи
      </h2>
      <p className="mt-2 max-w-[15rem] text-sm text-white/85 sm:max-w-md sm:text-base">
        {orderByLabel ? (
          <>
            Поръчай до <strong className="font-semibold text-white">{orderByLabel}</strong>, за да пристигне преди Коледа.
          </>
        ) : (
          "Зарадвай любимите си хора. Избери подаръците навреме."
        )}
      </p>
      <Link
        href={href}
        className="mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-white px-5 font-semibold text-[#8a121b] shadow-[0_6px_16px_-6px_rgb(0_0_0/0.45)] transition hover:bg-white/90 active:scale-[.98]"
      >
        Виж предложенията
        <ArrowRight className="h-[18px] w-[18px]" aria-hidden />
      </Link>
    </section>
  );
}
