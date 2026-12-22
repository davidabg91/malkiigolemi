"use client";

import { Check, ChevronRight, Percent, Sparkles } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState, type HTMLAttributes } from "react";
import { CategoryIcon } from "@/components/ui";
import type { MenuCategory } from "./HeaderClient";

/** So that crossing other rows on the way to the open subcategories does not change them. */
const HOVER_DELAY = 90;

/** About how tall the subcategories are, in px: 36 for each, 64 for the padding and the button under them. */
const heightOf = (c: MenuCategory) => c.children.length * 36 + 64;

const row = "flex h-10 items-center gap-3 rounded-xl px-3 font-semibold text-ink transition-colors";
const panel = "rounded-2xl border border-line bg-paper shadow-lift";

/**
 * What the „Категории“ button opens on a computer: a small list under the button, and beside it the subcategories
 * of the category under the mouse. `press` holds the admin's long press that starts the reordering.
 */
export function CategoryMenu({ categories, onNavigate, press, saved }: { categories: MenuCategory[]; onNavigate: () => void; press: HTMLAttributes<HTMLElement>; saved: boolean }) {
  const [opened, setOpened] = useState<{ id: number; top: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  /** Opens the subcategories level with their row, or a little higher when they would reach below the list. */
  const open = (c: MenuCategory | null, item: HTMLElement, delay = HOVER_DELAY) => {
    clearTimeout(timer.current);
    const list = item.parentElement;
    if (!c?.children.length || !list) {
      timer.current = setTimeout(() => setOpened(null), delay);
      return;
    }
    const top = Math.max(0, Math.min(item.offsetTop - list.scrollTop - 8, list.clientHeight - heightOf(c)));
    timer.current = setTimeout(() => setOpened((now) => (now?.id === c.id ? now : { id: c.id, top })), delay);
  };

  return (
    <motion.div
      id="mega-menu"
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4, transition: { duration: 0.1 } }}
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      className={`absolute left-0 top-full z-50 mt-2 hidden w-[17.5rem] lg:block ${panel}`}
    >
      {/* The subcategories are placed from the panel and not from this list, so its scrolling does not cut them. */}
      <ul className="max-h-[calc(100dvh-11rem)] overflow-y-auto overscroll-contain p-2">
        {saved && (
          <li className="mb-1 flex items-center gap-2 rounded-xl bg-forest px-3 py-2 text-xs font-semibold text-white">
            <Check className="h-4 w-4 shrink-0" aria-hidden />
            Новата подредба е запазена
          </li>
        )}
        {categories.map((c) => {
          const hasMore = c.children.length > 0;
          const isOpen = hasMore && opened?.id === c.id;
          return (
            <li key={c.id} onMouseEnter={(e) => open(c, e.currentTarget)} onFocus={(e) => open(c, e.currentTarget, 0)}>
              <Link href={`/kategoria/${c.slug}`} onClick={onNavigate} {...press} className={`${row} ${isOpen ? "bg-sand" : "hover:bg-sand"}`}>
                <CategoryIcon name={c.icon} className="h-5 w-5 shrink-0" />
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
                {hasMore && <ChevronRight className={`h-4 w-4 shrink-0 transition ${isOpen ? "translate-x-0.5" : "opacity-40"}`} aria-hidden />}
              </Link>
              {isOpen && (
                <div style={{ top: opened.top }} className={`absolute left-full ml-1.5 w-[17.5rem] p-2 ${panel}`}>
                  <ul>
                    {c.children.map((s) => (
                      <li key={s.slug}>
                        <Link
                          href={`/kategoria/${c.slug}/${s.slug}`}
                          onClick={onNavigate}
                          className="block rounded-xl px-3 py-2 text-[0.95rem] leading-tight text-ink-soft transition-colors hover:bg-sand hover:text-ink"
                        >
                          {s.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <div className="pt-2">
                    <Link
                      href={`/kategoria/${c.slug}`}
                      onClick={onNavigate}
                      className="flex h-10 items-center justify-between rounded-xl bg-sand px-3 text-sm font-semibold text-ink transition hover:brightness-[0.97]"
                    >
                      {c.count === 1 ? "Виж продукта" : `Виж всички ${c.count} продукта`}
                      <ChevronRight className="h-4 w-4" aria-hidden />
                    </Link>
                  </div>
                </div>
              )}
            </li>
          );
        })}
        <li className="mt-1.5 border-t border-line pt-1.5" onMouseEnter={(e) => open(null, e.currentTarget)} onFocus={(e) => open(null, e.currentTarget, 0)}>
          <Link href="/novi" onClick={onNavigate} className={`${row} hover:bg-sand`}>
            <Sparkles className="h-5 w-5 shrink-0" aria-hidden />
            Нови продукти
          </Link>
          <Link href="/promo" onClick={onNavigate} className={`${row} !text-tomato hover:bg-sand`}>
            <Percent className="h-5 w-5 shrink-0" aria-hidden />
            Промоции
          </Link>
        </li>
      </ul>
    </motion.div>
  );
}
