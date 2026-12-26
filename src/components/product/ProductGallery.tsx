"use client";

import { ChevronLeft, ChevronRight, Images, Maximize2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

type Slide = {
  key: string;
  background: string;
  /** The same visual at three sizes, rendered on the server, so photos and illustrated packs both work. */
  photo: ReactNode;
  thumb: ReactNode;
  zoomed: ReactNode;
};

/** A row of slides that is swiped sideways; the browser does the moving, this only follows which one is shown. */
function useStrip(count: number, start = 0) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(start);
  const index = Math.min(at, count - 1);
  const go = useCallback((i: number, smooth = true) => {
    const el = ref.current;
    if (!el) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: i * el.clientWidth, behavior: smooth && !calm ? "smooth" : "instant" });
  }, []);
  const onScroll = () => {
    const el = ref.current;
    if (el?.clientWidth) setAt(Math.round(el.scrollLeft / el.clientWidth));
  };
  return { ref, index, go, onScroll };
}

const strip = "no-scrollbar flex h-full w-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain";

/**
 * The product's photos on its page. With more than one they are swiped (or moved with the arrows on a computer),
 * a counter on the photo says how many there are, and a row of small ones under it opens any of them. A click
 * opens the photo full screen. `children` lie over the photo: the badges, the stamp, the free delivery banner.
 * On a phone the photo's upper right corner is for the heart (page.tsx), as on the product cards.
 */
export function ProductGallery({ label, slides, children }: { label: string; slides: Slide[]; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { ref, index, go, onScroll } = useStrip(slides.length);
  const thumbs = useRef<HTMLDivElement>(null);
  const many = slides.length > 1;

  // Keeps the current small photo in view, moving only their own row and never the page.
  useEffect(() => {
    const row = thumbs.current;
    const thumb = row?.children[index] as HTMLElement | undefined;
    if (row && thumb) row.scrollTo({ left: thumb.offsetLeft - (row.clientWidth - thumb.clientWidth) / 2, behavior: "smooth" });
  }, [index]);

  const arrow =
    "absolute top-1/2 z-[2] hidden h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-paper/90 text-ink shadow-soft transition hover:bg-paper disabled:pointer-events-none disabled:opacity-0 lg:grid";

  return (
    <div className="-mx-4 min-w-0 sm:-mx-6 lg:sticky lg:top-44 lg:mx-0 lg:self-start">
      <div
        // On a computer the photo leaves room for the row of small ones under it, so both fit on a laptop's screen.
        className={`group/zoom relative isolate aspect-square overflow-hidden lg:rounded-tile ${many ? "lg:w-full lg:max-h-[max(22rem,calc(100svh-18rem))]" : ""}`}
        role={many ? "group" : undefined}
        aria-label={many ? `Снимки: ${label}` : undefined}
      >
        <div ref={ref} onScroll={onScroll} className={strip}>
          {slides.map((s, i) => (
            <button
              key={s.key}
              type="button"
              onClick={() => setOpen(true)}
              // The ones out of sight are reached with the arrows or the small photos, not with Tab.
              tabIndex={i === index ? undefined : -1}
              aria-label={many ? `Увеличи снимка ${i + 1} от ${slides.length}: ${label}` : `Увеличи снимката: ${label}`}
              className="grid h-full w-full shrink-0 grid-cols-[100%] grid-rows-[100%] cursor-zoom-in snap-center snap-always place-items-center overflow-hidden"
              style={{ background: s.background }}
            >
              {s.photo}
            </button>
          ))}
        </div>

        <div className="pointer-events-none absolute right-[4.15rem] top-3 z-[1] flex h-[2.9rem] items-center gap-2 lg:right-4 lg:top-4 lg:h-auto">
          {many && (
            <span aria-hidden className="flex h-10 items-center gap-1.5 rounded-full bg-paper/85 px-3.5 text-sm font-semibold tabular-nums text-ink shadow-soft backdrop-blur">
              <Images className="h-[18px] w-[18px]" />
              {index + 1} / {slides.length}
            </span>
          )}
          <span className="grid h-10 w-10 place-items-center rounded-full bg-paper/85 text-ink opacity-80 shadow-soft backdrop-blur transition group-hover/zoom:scale-105 group-hover/zoom:opacity-100">
            <Maximize2 className="h-[18px] w-[18px]" aria-hidden />
          </span>
        </div>

        {many && (
          <>
            <button type="button" onClick={() => go(index - 1)} disabled={index === 0} aria-label="Предишна снимка" className={`${arrow} left-4`}>
              <ChevronLeft className="h-5 w-5" aria-hidden />
            </button>
            <button type="button" onClick={() => go(index + 1)} disabled={index === slides.length - 1} aria-label="Следваща снимка" className={`${arrow} right-4`}>
              <ChevronRight className="h-5 w-5" aria-hidden />
            </button>
          </>
        )}
        {children}
      </div>

      {many && (
        <div ref={thumbs} className="no-scrollbar relative flex gap-2 overflow-x-auto px-4 py-2.5 sm:px-6 lg:px-1">
          {slides.map((s, i) => (
            <button
              key={s.key}
              type="button"
              onClick={() => go(i)}
              aria-label={`Снимка ${i + 1} от ${slides.length}`}
              aria-current={i === index ? "true" : undefined}
              className={`isolate grid h-16 w-16 shrink-0 grid-cols-[100%] grid-rows-[100%] place-items-center overflow-hidden rounded-xl transition lg:h-20 lg:w-20 ${i === index ? "ring-2 ring-ink" : "opacity-70 ring-1 ring-line hover:opacity-100"}`}
              style={{ background: s.background }}
            >
              {s.thumb}
            </button>
          ))}
        </div>
      )}

      {open && (
        <FullScreen
          label={label}
          slides={slides}
          start={index}
          onClose={(last) => {
            setOpen(false);
            go(last, false);
          }}
        />
      )}
    </div>
  );
}

function FullScreen({ label, slides, start, onClose }: { label: string; slides: Slide[]; start: number; onClose: (last: number) => void }) {
  const { ref, index, go, onScroll } = useStrip(slides.length, start);
  const many = slides.length > 1;
  const close = () => onClose(index);

  // Opens on the photo that was clicked.
  useEffect(() => go(start, false), [go, start]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose(index);
      if (e.key === "ArrowLeft" && index > 0) go(index - 1);
      if (e.key === "ArrowRight" && index < slides.length - 1) go(index + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, go, onClose, slides.length]);

  const round = "grid h-11 w-11 place-items-center rounded-full bg-white/15 text-white backdrop-blur transition hover:scale-105 hover:bg-white/25 disabled:opacity-30";

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onClick={close}
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/80 p-4 backdrop-blur-md transition-all duration-300 sm:p-8"
    >
      <div
        // Taller on a phone, so a tall photo opens bigger here than it is on the page.
        className="relative aspect-[3/4] max-h-[82vh] w-full max-w-[min(88vw,750px)] overflow-hidden rounded-3xl bg-neutral-900/60 shadow-2xl ring-1 ring-white/10 sm:aspect-square"
        onClick={(e) => e.stopPropagation()}
      >
        <div ref={ref} onScroll={onScroll} className={strip}>
          {slides.map((s) => (
            <div key={s.key} className="flex h-full w-full shrink-0 snap-center snap-always items-center justify-center p-2 sm:p-4 [&>*]:max-h-full [&>*]:max-w-full [&>*]:object-contain">
              {s.zoomed}
            </div>
          ))}
        </div>
      </div>

      {many && (
        <div className="mt-3 flex items-center gap-4" onClick={(e) => e.stopPropagation()}>
          <button type="button" onClick={() => go(index - 1)} disabled={index === 0} aria-label="Предишна снимка" className={round}>
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </button>
          <span className="text-sm font-semibold tabular-nums text-white" aria-live="polite">
            {index + 1} / {slides.length}
          </span>
          <button type="button" onClick={() => go(index + 1)} disabled={index === slides.length - 1} aria-label="Следваща снимка" className={round}>
            <ChevronRight className="h-5 w-5" aria-hidden />
          </button>
        </div>
      )}

      <p className="mt-3 text-center text-xs font-medium text-white/70">
        {label} · <span className="text-white/40">Натисни извън снимката или Esc, за да затвориш</span>
      </p>

      <button type="button" onClick={close} aria-label="Затвори" className={`${round} absolute right-4 top-4 sm:right-6 sm:top-6`}>
        <X className="h-5 w-5" />
      </button>
    </div>,
    document.body,
  );
}
