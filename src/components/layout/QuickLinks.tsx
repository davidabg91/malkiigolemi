"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { SnowCap } from "@/components/season/SnowCap";

/**
 * A button in the header row. It leans like the shop's headings: white, with a red or orange field at its start that
 * holds a sign made of letters („%“, „24ч“), no drawn icon and nothing black. The shape and the sizes are in
 * globals.css (`.cat-chip`): on a phone they follow the scroll position (`--p`), on a computer they are larger and fixed.
 */
const chip =
  "cat-chip flex shrink-0 items-center justify-center text-center font-bold leading-[1.1] transition-[filter,scale,translate] duration-200 hover:brightness-[0.97] active:scale-95 md:text-left md:hover:-translate-y-0.5 md:hover:brightness-[1.03]";

/** How far the page must be scrolled for the buttons to reach their small size, in pixels. */
const SHRINK_OVER = 150;

/**
 * Keeps `--p` on the row in step with the scroll position: 0 at the top of the page, 1 once it is scrolled
 * `SHRINK_OVER` pixels. It is written straight to the element, once per frame, so scrolling re-renders nothing.
 */
function useScrollProgress(row: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const t = Math.min(1, Math.max(0, window.scrollY / SHRINK_OVER));
      // Eased at both ends, so the shrinking starts and settles gently.
      const p = (t * t * (3 - 2 * t)).toFixed(4);
      el.style.setProperty("--p", p);
      // The header itself is clear at the top of the page and turns milky as the page slides under it.
      el.closest<HTMLElement>(".site-header")?.style.setProperty("--p", p);
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [row]);
}

/**
 * Which way the row can still move, for the arrows a computer shows at its ends. Looked at again when it is
 * scrolled and when its width or the number of its buttons changes.
 */
function useRowEnds(row: React.RefObject<HTMLElement | null>, count: number) {
  const [ends, setEnds] = useState({ back: false, on: false });
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const look = () => {
      const back = el.scrollLeft > 4;
      const on = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
      setEnds((was) => (was.back === back && was.on === on ? was : { back, on }));
    };
    const size = new ResizeObserver(look);
    size.observe(el);
    for (const button of el.children) size.observe(button);
    el.addEventListener("scroll", look, { passive: true });
    return () => {
      size.disconnect();
      el.removeEventListener("scroll", look);
    };
  }, [row, count]);
  return ends;
}

/** An arrow at one end of the row; only on a computer, on a phone the row is swiped. */
function RowArrow({ way, show, onClick }: { way: "back" | "on"; show: boolean; onClick: () => void }) {
  const Icon = way === "back" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={way === "back" ? "Предишните връзки" : "Още връзки"}
      className={`absolute top-[calc(50%-0.4rem)] z-10 hidden h-11 w-11 -translate-y-1/2 place-items-center rounded-full text-ink transition-[opacity,visibility,filter,scale] duration-200 raised hover:brightness-[0.97] active:scale-95 md:grid ${
        way === "back" ? "-left-2 xl:-left-4" : "-right-2 xl:-right-4"
      } ${show ? "" : "invisible opacity-0"}`}
    >
      <Icon className="h-5 w-5" strokeWidth={2.4} aria-hidden />
    </button>
  );
}

type QuickLink = {
  href: string;
  label: string;
  /** Broken into two lines where a computer's window is too narrow for the whole row. */
  twoLines?: boolean;
  /** The sign before the name (`.cat-chip-mark`). */
  mark?: string;
};

/** What there is besides the categories, which have the button and the home page's tiles to themselves. */
const LINKS: QuickLink[] = [
  { href: "/promo", label: "Промоции", mark: "%" },
  { href: "/novi", label: "Нови", mark: "new" },
  { href: "/nalichni", label: "Налични веднага", twoLines: true, mark: "24ч" },
  { href: "/nai-tarseni", label: "Най-търсени", mark: "топ" },
  { href: "/bezplatna-dostavka", label: "Безплатна доставка", twoLines: true, mark: "0€" },
  { href: "/do-5-evro", label: "До 5 €", mark: "€" },
  { href: "/produkti", label: "Всички продукти", twoLines: true },
];

/** `empty`: the addresses of the lists with nothing in them right now (lib/quick-links.ts). */
export function QuickLinks({ empty }: { empty: string[] }) {
  const links = LINKS.filter((l) => !empty.includes(l.href));
  const rowRef = useRef<HTMLElement>(null);
  useScrollProgress(rowRef);
  const ends = useRowEnds(rowRef, links.length);
  /** Most of a screenful, so the last button seen stays in sight. */
  const slide = (way: 1 | -1) => {
    const el = rowRef.current;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el?.scrollBy({ left: way * el.clientWidth * 0.75, behavior: calm ? "auto" : "smooth" });
  };

  return (
    <div className="relative">
      <RowArrow way="back" show={ends.back} onClick={() => slide(-1)} />
      <RowArrow way="on" show={ends.on} onClick={() => slide(1)} />
      <nav
        ref={rowRef}
        data-back={ends.back || undefined}
        data-on={ends.on || undefined}
        aria-label="Бързи връзки"
        // Centred on a computer; "safe" keeps the first buttons reachable when the row is wider than the screen.
        className="cat-row no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-3 pb-4 pt-1 sm:-mx-2 sm:px-2 md:justify-center-safe"
      >
        {links.map(({ href, label, twoLines, mark }) => (
          <Link key={href} href={href} className={chip}>
            {mark && (
              <span className="cat-chip-mark" data-short={mark.length === 1 || undefined} aria-hidden>
                {mark}
              </span>
            )}
            <span className={`whitespace-nowrap ${twoLines ? "md:max-[86rem]:w-min md:max-[86rem]:whitespace-normal" : ""}`}>{label}</span>
            <SnowCap thin />
          </Link>
        ))}
      </nav>
    </div>
  );
}
