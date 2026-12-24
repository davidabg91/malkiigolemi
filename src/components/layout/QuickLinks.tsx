"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ComponentType } from "react";
import { SnowCap } from "@/components/season/SnowCap";
import { AtOnce, FreeTruck, Hot, SaleTag, Storefront, UpToFive } from "@/components/shop-icons";

/**
 * A button in the header row. On a phone it is a low capsule with a small coloured sign made of letters („%“, „24ч“)
 * before its name, no drawn icon; the sizes are in globals.css (`.cat-chip`) and follow the scroll position (`--p`).
 * On a tablet it is a raised card with the icon above the name, and on a computer the buttons share the whole row,
 * lower, with the icon before the name.
 */
const chip =
  "cat-chip flex shrink-0 items-center justify-center text-center font-bold leading-[1.1] text-ink transition-[filter,scale] duration-200 raised hover:brightness-[0.97] active:scale-95 md:h-[4.9rem] md:min-w-[6.25rem] md:max-w-[8rem] md:flex-col md:gap-1.5 md:rounded-[1.15rem] md:px-2.5 md:text-[0.84rem] lg:h-14 lg:min-w-0 lg:max-w-none lg:flex-1 lg:flex-row lg:gap-1.5 lg:px-1.5 lg:text-left lg:text-[0.78rem] xl:gap-2.5 xl:px-2 xl:text-[0.92rem]";
const chipIcon = "h-8 w-8 shrink-0 max-md:hidden lg:max-xl:h-7 lg:max-xl:w-7";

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

// A 14-point starburst, wider than tall, around the centre of a 48 × 38 box.
const BURST = Array.from({ length: 28 }, (_, i) => {
  const r = i % 2 ? 19.5 : 23.5;
  const a = (i * Math.PI) / 14;
  return `${(24 + r * Math.sin(a)).toFixed(2)},${(19 - r * 0.78 * Math.cos(a)).toFixed(2)}`;
}).join(" ");

/** The red "NEW" sticker shops put on fresh arrivals. */
function NewSign({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 38" className={className} aria-hidden>
      <polygon points={BURST} className="fill-tomato" />
      <text
        x="24"
        y="24.2"
        textAnchor="middle"
        transform="rotate(-12 24 19)"
        className="fill-white"
        style={{ font: "900 15px var(--font-onest), sans-serif", letterSpacing: "0.02em" }}
      >
        NEW
      </text>
    </svg>
  );
}

type QuickLink = {
  href: string;
  label: string;
  Icon: ComponentType<{ className?: string; strokeWidth?: number; "aria-hidden"?: boolean }>;
  className?: string;
  twoLines?: boolean;
  /** The sign before the name on a phone and its colour (`.cat-chip-mark`). */
  mark?: { text: string; tone: "red" | "dark" | "orange" };
};

/** What there is besides the categories, which have the button and the home page's tiles to themselves. */
const LINKS: QuickLink[] = [
  { href: "/promo", label: "Промоции", Icon: SaleTag, className: `${chipIcon} text-tomato`, mark: { text: "%", tone: "red" } },
  { href: "/novi", label: "Нови", Icon: NewSign, className: "-my-0.5 h-9 w-11 shrink-0 max-md:hidden", mark: { text: "new", tone: "dark" } },
  { href: "/nalichni", label: "Налични веднага", Icon: AtOnce, twoLines: true, mark: { text: "24ч", tone: "orange" } },
  { href: "/nai-tarseni", label: "Най-търсени", Icon: Hot, mark: { text: "топ", tone: "dark" } },
  { href: "/bezplatna-dostavka", label: "Безплатна доставка", Icon: FreeTruck, twoLines: true, mark: { text: "0€", tone: "red" } },
  { href: "/do-5-evro", label: "До 5 €", Icon: UpToFive, mark: { text: "€", tone: "orange" } },
  { href: "/produkti", label: "Всички продукти", Icon: Storefront, twoLines: true },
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
        {links.map(({ href, label, Icon, className, twoLines, mark }) => (
          <Link key={href} href={href} className={chip}>
            {mark && (
              <span className="cat-chip-mark" data-tone={mark.tone} data-short={mark.text.length === 1 || undefined} aria-hidden>
                {mark.text}
              </span>
            )}
            <Icon className={className ?? chipIcon} strokeWidth={1.75} aria-hidden />
            <span className={`whitespace-nowrap ${twoLines ? "md:w-min md:whitespace-normal" : ""}`}>{label}</span>
            <SnowCap thin />
          </Link>
        ))}
      </nav>
    </div>
  );
}
