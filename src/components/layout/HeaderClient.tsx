"use client";

import { Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Heart, LayoutGrid, Loader2, Menu, Phone, ShoppingBag, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useEffectEvent, useMemo, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { reorderCategories } from "@/actions/admin";
import type { AdminAlerts } from "@/lib/admin-alerts";
import { CategoryIcon, FacebookIcon, Logo } from "@/components/ui";
import { formatPrice } from "@/lib/format";
import { setIsAdmin } from "@/lib/admin-flag";
import { site } from "@/lib/site";
import { cartTotals, useCart, useHydrated, useWishlist } from "@/lib/store";
import { AccountButton } from "./AccountButton";
import { AdminViewsLoader } from "@/components/admin/ProductViews";
import { ShareButton } from "@/components/ShareButton";
import { arrayMove, CategoryNav } from "./CategoryNav";
import { SearchBox } from "./SearchBox";

export type MenuCategory = {
  id: number;
  slug: string;
  name: string;
  icon: string;
  tone: string;
  count: number;
  children: { slug: string; name: string }[];
};

function useLockScroll(locked: boolean) {
  useEffect(() => {
    if (!locked) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [locked]);
}

function CountBadge({ n, className = "-right-0.5 -top-0.5" }: { n: number; className?: string }) {
  if (n <= 0) return null;
  return (
    <span className={`absolute grid h-5 min-w-5 place-items-center rounded-full bg-tomato px-1 text-[0.68rem] font-bold text-white shadow-sm pointer-events-none ${className}`}>
      {n > 99 ? "99+" : n}
    </span>
  );
}

/** `hat`: the logo wears its Christmas hat (Админ → Коледа); passed on to the phone menu, which is drawn outside the page. */
export function HeaderClient({ tree, isAdmin, adminAlerts = null, hat = false }: { tree: MenuCategory[]; isAdmin: boolean; adminAlerts?: AdminAlerts | null; hat?: boolean }) {
  const [catItems, setCatItems] = useState<MenuCategory[]>(tree);
  // The row of buttons has only categories with something on sale; the same list as long as the menu is the same.
  const stocked = useMemo(() => tree.filter((c) => c.count > 0), [tree]);
  const [megaReordering, setMegaReordering] = useState(false);
  const [mobileReordering, setMobileReordering] = useState(false);
  // Take a new menu from the server, unless the admin is in the middle of reordering it.
  const [syncedTree, setSyncedTree] = useState(tree);
  if (tree !== syncedTree && !megaReordering && !mobileReordering) {
    setSyncedTree(tree);
    setCatItems(tree);
  }
  const [isPending, startTransition] = useTransition();
  const [savedToast, setSavedToast] = useState(false);
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [dragOverId, setDragOverId] = useState<number | null>(null);

  const [mega, setMega] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  const megaRef = useRef<HTMLDivElement>(null);
  const hydrated = useHydrated();
  const items = useCart((s) => s.items);
  const openCart = useCart((s) => s.setOpen);
  const wishCount = useWishlist((s) => s.items.length);
  const { count, subtotal } = cartTotals(hydrated ? items : []);

  useLockScroll(drawer);

  // Shop pages with admin tools (arranging products) learn from here that an admin is looking.
  useEffect(() => setIsAdmin(isAdmin), [isAdmin]);

  // Long-press detection on the desktop "Категории" button
  const catLongPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const catStartPos = useRef<{ x: number; y: number } | null>(null);
  const catHasLongPressed = useRef(false);

  const handleCatPointerDown = (e: React.PointerEvent) => {
    if (!isAdmin) return;
    catHasLongPressed.current = false;
    catStartPos.current = { x: e.clientX, y: e.clientY };
    catLongPressTimer.current = setTimeout(() => {
      catHasLongPressed.current = true;
      if (typeof window !== "undefined" && "vibrate" in navigator) {
        try {
          navigator.vibrate([45, 30, 45]);
        } catch {}
      }
      setMega(true);
      setMegaReordering(true);
    }, 450);
  };

  const handleCatPointerMove = (e: React.PointerEvent) => {
    if (!catStartPos.current || !catLongPressTimer.current) return;
    const dx = Math.abs(e.clientX - catStartPos.current.x);
    const dy = Math.abs(e.clientY - catStartPos.current.y);
    if (dx > 8 || dy > 8) {
      clearTimeout(catLongPressTimer.current);
      catLongPressTimer.current = null;
    }
  };

  const handleCatPointerUp = () => {
    if (catLongPressTimer.current) {
      clearTimeout(catLongPressTimer.current);
      catLongPressTimer.current = null;
    }
  };

  const handleCatClick = () => {
    if (catHasLongPressed.current) {
      catHasLongPressed.current = false;
      return;
    }
    setMega((v) => !v);
  };

  // Long-press detection on individual categories inside desktop mega-menu
  const megaCardPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const megaCardStartPos = useRef<{ x: number; y: number } | null>(null);

  const handleMegaCardPointerDown = (e: React.PointerEvent) => {
    if (!isAdmin || megaReordering) return;
    megaCardStartPos.current = { x: e.clientX, y: e.clientY };
    megaCardPressTimer.current = setTimeout(() => {
      if (typeof window !== "undefined" && "vibrate" in navigator) {
        try {
          navigator.vibrate([45, 30, 45]);
        } catch {}
      }
      setMegaReordering(true);
    }, 450);
  };

  const handleMegaCardPointerMove = (e: React.PointerEvent) => {
    if (!megaCardStartPos.current || !megaCardPressTimer.current) return;
    const dx = Math.abs(e.clientX - megaCardStartPos.current.x);
    const dy = Math.abs(e.clientY - megaCardStartPos.current.y);
    if (dx > 8 || dy > 8) {
      clearTimeout(megaCardPressTimer.current);
      megaCardPressTimer.current = null;
    }
  };

  const handleMegaCardPointerUp = () => {
    if (megaCardPressTimer.current) {
      clearTimeout(megaCardPressTimer.current);
      megaCardPressTimer.current = null;
    }
  };

  // Long-press detection in mobile drawer
  const mobilePressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mobileStartPos = useRef<{ x: number; y: number } | null>(null);
  const mobileHasLongPressed = useRef(false);

  const handleMobilePointerDown = (e: React.PointerEvent) => {
    if (!isAdmin || mobileReordering) return;
    mobileHasLongPressed.current = false;
    mobileStartPos.current = { x: e.clientX, y: e.clientY };
    mobilePressTimer.current = setTimeout(() => {
      mobileHasLongPressed.current = true;
      if (typeof window !== "undefined" && "vibrate" in navigator) {
        try {
          navigator.vibrate([45, 30, 45]);
        } catch {}
      }
      setMobileReordering(true);
    }, 450);
  };

  const handleMobilePointerMove = (e: React.PointerEvent) => {
    if (!mobileStartPos.current || !mobilePressTimer.current) return;
    const dy = Math.abs(e.clientY - mobileStartPos.current.y);
    const dx = Math.abs(e.clientX - mobileStartPos.current.x);
    if (dy > 8 || dx > 8) {
      clearTimeout(mobilePressTimer.current);
      mobilePressTimer.current = null;
    }
  };

  const handleMobilePointerUp = () => {
    if (mobilePressTimer.current) {
      clearTimeout(mobilePressTimer.current);
      mobilePressTimer.current = null;
    }
  };

  const handleSaveMegaReorder = () => {
    startTransition(async () => {
      try {
        await reorderCategories(catItems.map((c) => c.id));
        setSavedToast(true);
        setTimeout(() => setSavedToast(false), 3000);
      } catch (err) {
        console.error("Failed to reorder categories:", err);
      } finally {
        setMegaReordering(false);
        setDraggingId(null);
        setDragOverId(null);
      }
    });
  };

  const handleSaveMobileReorder = () => {
    startTransition(async () => {
      try {
        await reorderCategories(catItems.map((c) => c.id));
        setSavedToast(true);
        setTimeout(() => setSavedToast(false), 3000);
      } catch (err) {
        console.error("Failed to reorder categories:", err);
      } finally {
        setMobileReordering(false);
      }
    });
  };

  // Effect events always see the latest reorder state, so the listeners are added once per opening.
  const onMegaKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    if (megaReordering) handleSaveMegaReorder();
    else setMega(false);
  });
  const onMegaPointerDown = useEffectEvent((e: PointerEvent) => {
    if (megaRef.current?.contains(e.target as Node)) return;
    if (megaReordering) handleSaveMegaReorder();
    setMega(false);
  });

  useEffect(() => {
    if (!mega) return;
    const onKey = (e: KeyboardEvent) => onMegaKey(e);
    const onDown = (e: PointerEvent) => onMegaPointerDown(e);
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [mega]);

  const plainBtn = "relative grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink transition hover:bg-sand";
  const iconBtn = "relative grid h-[2.4rem] w-[2.4rem] shrink-0 place-items-center md:h-12 md:w-12 rounded-full text-ink transition raised hover:brightness-[0.97] active:scale-95";

  return (
    <header className="sticky top-0 z-40 site-header" ref={megaRef}>
      <div className="container-shop">
        <div className="site-header-row flex h-[4.25rem] items-center gap-1 max-sm:-mx-1 sm:gap-4 md:h-[5.5rem]">
          <button type="button" className={`${plainBtn} -ml-2 max-sm:w-10 lg:hidden`} onClick={() => setDrawer(true)} aria-label="Отвори менюто">
            <Menu className="h-7 w-7" strokeWidth={2.4} />
          </button>

          <span className="group/logo min-w-0 max-md:flex-1">
            <Logo header festive={hat} />
          </span>

          <button
            type="button"
            onClick={handleCatClick}
            onPointerDown={handleCatPointerDown}
            onPointerMove={handleCatPointerMove}
            onPointerUp={handleCatPointerUp}
            onPointerCancel={handleCatPointerUp}
            aria-expanded={mega}
            aria-controls="mega-menu"
            className={`ml-2 hidden h-12 items-center gap-2 rounded-full px-5 font-semibold transition lg:inline-flex ${
              megaReordering
                ? "bg-forest-deep ring-2 ring-lime text-lime shadow-lift"
                : mega
                ? "bg-ink text-cream"
                : "bg-forest text-white hover:bg-forest-deep"
            }`}
          >
            {megaReordering ? (
              <LayoutGrid className="h-[18px] w-[18px] text-lime animate-pulse" />
            ) : mega ? (
              <X className="h-[18px] w-[18px]" />
            ) : (
              <LayoutGrid className="h-[18px] w-[18px]" />
            )}
            Категории
          </button>

          <SearchBox className="hidden flex-1 md:block" />

          <a href={site.phoneHref} className="hidden items-center gap-2 whitespace-nowrap rounded-full px-3 py-2 text-sm font-semibold hover:bg-sand xl:inline-flex">
            <Phone className="h-4 w-4 text-forest" aria-hidden />
            {site.phone}
          </a>

          <div className="ml-auto flex items-center gap-2 md:ml-0">
            <AccountButton alerts={adminAlerts} />
            <Link href="/lyubimi" className={iconBtn} aria-label={`Любими продукти (${hydrated ? wishCount : 0})`}>
              <Heart className="h-[22px] w-[22px]" strokeWidth={2} />
              <CountBadge n={hydrated ? wishCount : 0} />
            </Link>
            <button
              type="button"
              onClick={() => openCart(true)}
              className="relative inline-flex h-[2.4rem] min-w-[2.4rem] shrink-0 items-center justify-center gap-2.5 rounded-full font-semibold text-ink transition raised hover:brightness-[0.97] active:scale-95 md:h-12 md:px-5"
              aria-label={`Количка, ${count} продукта`}
            >
              <span className="relative inline-flex">
                <ShoppingBag className="h-[22px] w-[22px]" strokeWidth={2} />
                <CountBadge n={count} className="-right-3 -top-3" />
              </span>
              <span className="hidden text-sm tabular-nums md:inline">{formatPrice(subtotal)}</span>
            </button>
          </div>
        </div>

        <SearchBox className="pb-3.5 max-sm:-mx-1 md:hidden" />

        <CategoryNav tree={stocked} isAdmin={isAdmin} />
        {isAdmin && <AdminViewsLoader />}
      </div>

      {/* Desktop mega menu */}
      <AnimatePresence>
        {mega && (
          <motion.div
            id="mega-menu"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6, transition: { duration: 0.12 } }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-x-0 top-full hidden border-b border-line bg-paper shadow-lift lg:block"
          >
            <div className="container-shop py-8">
              {/* Admin reordering banner inside Mega Menu */}
              {megaReordering && (
                <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-forest-deep px-5 py-3.5 text-cream shadow-lift animate-rise">
                  <div className="flex items-center gap-2 text-sm">
                    <div>
                      <span className="font-bold text-lime">Режим на подреждане:</span>
                      <span className="ml-2 text-xs text-cream/80 sm:text-sm">
                        Хвани и премести с мишката или използвай стрелките ‹ ›.
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveMegaReorder}
                    disabled={isPending}
                    className="inline-flex items-center gap-1.5 rounded-full bg-lime px-5 py-2 text-xs font-bold text-ink shadow transition hover:bg-lime-deep hover:scale-105 active:scale-95 disabled:opacity-50"
                  >
                    {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5 stroke-[3]" />}
                    <span>{isPending ? "Запазване..." : "Готово"}</span>
                  </button>
                </div>
              )}

              {/* Saved toast */}
              {savedToast && (
                <div className="mb-4 flex items-center gap-2 rounded-xl bg-forest px-4 py-2 text-xs font-semibold text-white shadow-soft animate-rise">
                  <Check className="h-4 w-4 text-lime" />
                  <span>Новата подредба на категориите е запазена успешно и се показва на всички!</span>
                </div>
              )}

              <div className="grid grid-cols-4 gap-x-8 gap-y-7">
                {catItems.map((c, index) => {
                  const isOdd = index % 2 !== 0;
                  const isCurrentDragging = draggingId === c.id;
                  const isOver = dragOverId === c.id && draggingId !== c.id;
                  const wiggleClass = megaReordering
                    ? isOdd
                      ? "animate-[ios-jiggle_0.28s_ease-in-out_infinite_alternate]"
                      : "animate-[ios-jiggle-alt_0.31s_ease-in-out_infinite_alternate]"
                    : "";

                  return (
                    <div
                      key={c.id}
                      draggable={megaReordering}
                      onPointerDown={handleMegaCardPointerDown}
                      onPointerMove={handleMegaCardPointerMove}
                      onPointerUp={handleMegaCardPointerUp}
                      onPointerCancel={handleMegaCardPointerUp}
                      onDragStart={(e) => {
                        if (!megaReordering) return;
                        setDraggingId(c.id);
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", String(c.id));
                      }}
                      onDragOver={(e) => {
                        if (!megaReordering || draggingId === null) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        if (dragOverId !== c.id) setDragOverId(c.id);
                      }}
                      onDrop={(e) => {
                        if (!megaReordering || draggingId === null) return;
                        e.preventDefault();
                        const fromIndex = catItems.findIndex((x) => x.id === draggingId);
                        const toIndex = catItems.findIndex((x) => x.id === c.id);
                        if (fromIndex !== -1 && toIndex !== -1 && fromIndex !== toIndex) {
                          setCatItems((prev) => arrayMove(prev, fromIndex, toIndex));
                        }
                        setDraggingId(null);
                        setDragOverId(null);
                      }}
                      onDragEnd={() => {
                        setDraggingId(null);
                        setDragOverId(null);
                      }}
                      className={`relative rounded-2xl transition-all ${wiggleClass} ${
                        isCurrentDragging ? "opacity-30 scale-95" : ""
                      } ${isOver ? "ring-2 ring-lime ring-offset-4 bg-sand/40 p-2" : ""}`}
                    >
                      {megaReordering ? (
                        <div className="rounded-2xl border border-forest/20 bg-cream/70 p-3 shadow-soft">
                          <div className="flex items-center justify-between gap-1 mb-2">
                            <button
                              type="button"
                              onClick={() => setCatItems((prev) => arrayMove(prev, index, index - 1))}
                              disabled={index === 0}
                              className="grid h-6 w-6 place-items-center rounded-full bg-sand text-ink hover:bg-forest hover:text-white disabled:opacity-20"
                              title="Премести наляво"
                            >
                              <ChevronLeft className="h-4 w-4" />
                            </button>
                            <span className="text-xs font-mono font-bold text-ink-soft">#{index + 1}</span>
                            <button
                              type="button"
                              onClick={() => setCatItems((prev) => arrayMove(prev, index, index + 1))}
                              disabled={index === catItems.length - 1}
                              className="grid h-6 w-6 place-items-center rounded-full bg-sand text-ink hover:bg-forest hover:text-white disabled:opacity-20"
                              title="Премести надясно"
                            >
                              <ChevronRight className="h-4 w-4" />
                            </button>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-ink raised">
                              <CategoryIcon name={c.icon} className="h-5 w-5" />
                            </span>
                            <span className="font-semibold text-ink">{c.name}</span>
                          </div>
                        </div>
                      ) : (
                        <>
                          <Link href={`/kategoria/${c.slug}`} onClick={() => setMega(false)} className="group flex items-center gap-3">
                            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-ink transition raised group-hover:scale-105">
                              <CategoryIcon name={c.icon} className="h-5 w-5" />
                            </span>
                            <span className="font-semibold group-hover:text-forest">{c.name}</span>
                          </Link>
                          <ul className="mt-3 space-y-1.5 pl-14">
                            {c.children.map((s) => (
                              <li key={s.slug}>
                                <Link href={`/kategoria/${c.slug}/${s.slug}`} onClick={() => setMega(false)} className="text-sm text-ink-soft hover:text-ink hover:underline">
                                  {s.name}
                                </Link>
                              </li>
                            ))}
                          </ul>
                        </>
                      )}
                    </div>
                  );
                })}
                <div className="flex flex-col gap-3">
                  <Link href="/promo" onClick={() => setMega(false)} className="rounded-2xl bg-tomato px-5 py-4 font-semibold text-white transition hover:brightness-95">
                    Промоции
                    <span className="mt-0.5 block text-sm font-normal text-white/85">Намаления и цени за количество</span>
                  </Link>
                  <Link href="/novi" onClick={() => setMega(false)} className="rounded-2xl px-5 py-4 font-semibold text-ink transition raised hover:brightness-[0.97]">
                    Нови продукти
                    <span className="mt-0.5 block text-sm font-normal text-ink/75">Току-що пристигнали</span>
                  </Link>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile drawer */}
      {hydrated &&
        createPortal(
          <AnimatePresence>
            {drawer && (
              <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Меню">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 bg-ink/50"
                  onClick={() => {
                    if (mobileReordering) handleSaveMobileReorder();
                    setDrawer(false);
                  }}
                />
                <motion.div
                  initial={{ x: "-100%" }}
                  animate={{ x: 0 }}
                  exit={{ x: "-100%", transition: { duration: 0.2 } }}
                  transition={{ type: "spring", stiffness: 360, damping: 36 }}
                  className="absolute inset-y-0 left-0 flex w-[88%] max-w-sm flex-col bg-cream"
                >
                  <div className="flex h-[4.5rem] items-center justify-between border-b border-line px-5">
                    <Logo festive={hat} />
                    <button
                      type="button"
                      className={plainBtn}
                      onClick={() => {
                        if (mobileReordering) handleSaveMobileReorder();
                        setDrawer(false);
                      }}
                      aria-label="Затвори менюто"
                    >
                      <X className="h-6 w-6" />
                    </button>
                  </div>
                  <div className="flex-1 overflow-y-auto px-3 py-4">
                    {/* Mobile reordering banner */}
                    {mobileReordering && (
                      <div className="sticky top-0 z-20 mb-3 flex items-center justify-between rounded-2xl bg-forest-deep px-4 py-2.5 text-cream shadow-lift animate-rise">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-bold text-lime">Подреждане на категории:</span>
                        </div>
                        <button
                          type="button"
                          onClick={handleSaveMobileReorder}
                          disabled={isPending}
                          className="inline-flex items-center gap-1.5 rounded-full bg-lime px-3.5 py-1.5 text-xs font-bold text-ink shadow active:scale-95 disabled:opacity-50"
                        >
                          {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5 stroke-[3]" />}
                          <span>{isPending ? "Запазване..." : "Готово"}</span>
                        </button>
                      </div>
                    )}

                    {savedToast && (
                      <div className="mb-3 flex items-center gap-2 rounded-xl bg-forest px-3.5 py-1.5 text-xs font-semibold text-white shadow-soft animate-rise">
                        <Check className="h-3.5 w-3.5 text-lime" />
                        <span>Новата подредба е запазена успешно!</span>
                      </div>
                    )}

                    <div className="mb-3 grid grid-cols-2 gap-2 px-2">
                      <Link href="/promo" onClick={() => setDrawer(false)} className="rounded-2xl bg-tomato px-4 py-3 text-sm font-semibold text-white">
                        Промоции
                      </Link>
                      <Link href="/novi" onClick={() => setDrawer(false)} className="rounded-2xl px-4 py-3 text-sm font-semibold text-ink raised">
                        Нови продукти
                      </Link>
                    </div>
                    <ul>
                      {catItems.map((c, index) => {
                        const isOpen = expanded === c.id;
                        const isOdd = index % 2 !== 0;
                        const wiggleClass = mobileReordering
                          ? isOdd
                            ? "animate-[ios-jiggle_0.28s_ease-in-out_infinite_alternate]"
                            : "animate-[ios-jiggle-alt_0.31s_ease-in-out_infinite_alternate]"
                          : "";

                        return (
                          <li
                            key={c.id}
                            onPointerDown={handleMobilePointerDown}
                            onPointerMove={handleMobilePointerMove}
                            onPointerUp={handleMobilePointerUp}
                            onPointerCancel={handleMobilePointerUp}
                            className={`border-b border-line/70 last:border-0 select-none ${wiggleClass}`}
                          >
                            {mobileReordering ? (
                              <div className="flex min-h-14 items-center justify-between gap-2 px-2 py-2">
                                <div className="flex items-center gap-2.5">
                                  <span className="text-xs font-mono font-bold text-ink-soft">#{index + 1}</span>
                                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-ink raised">
                                    <CategoryIcon name={c.icon} className="h-5 w-5" />
                                  </span>
                                  <span className="font-semibold text-ink text-sm">{c.name}</span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setCatItems((prev) => arrayMove(prev, index, index - 1))}
                                    disabled={index === 0}
                                    className="grid h-8 w-8 place-items-center rounded-full bg-sand text-ink hover:bg-forest hover:text-white disabled:opacity-20 shadow-sm"
                                    title="Премести нагоре"
                                    aria-label={`Премести ${c.name} нагоре`}
                                  >
                                    <ChevronUp className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setCatItems((prev) => arrayMove(prev, index, index + 1))}
                                    disabled={index === catItems.length - 1}
                                    className="grid h-8 w-8 place-items-center rounded-full bg-sand text-ink hover:bg-forest hover:text-white disabled:opacity-20 shadow-sm"
                                    title="Премести надолу"
                                    aria-label={`Премести ${c.name} надолу`}
                                  >
                                    <ChevronDown className="h-4 w-4" />
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex items-center">
                                <Link
                                  href={`/kategoria/${c.slug}`}
                                  onClick={(e) => {
                                    if (mobileHasLongPressed.current) {
                                      e.preventDefault();
                                      mobileHasLongPressed.current = false;
                                      return;
                                    }
                                    setDrawer(false);
                                  }}
                                  className="flex min-h-14 flex-1 items-center gap-3 px-2 font-medium"
                                >
                                  <span className="grid h-10 w-10 place-items-center rounded-xl text-ink raised">
                                    <CategoryIcon name={c.icon} className="h-5 w-5" />
                                  </span>
                                  {c.name}
                                </Link>
                                <button
                                  type="button"
                                  className={plainBtn}
                                  aria-expanded={isOpen}
                                  aria-label={`Подкатегории на ${c.name}`}
                                  onClick={() => setExpanded(isOpen ? null : c.id)}
                                >
                                  <ChevronDown className={`h-5 w-5 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                                </button>
                              </div>
                            )}
                            {!mobileReordering && isOpen && (
                              <ul className="pb-3 pl-[3.75rem]">
                                {c.children.map((s) => (
                                  <li key={s.slug}>
                                    <Link href={`/kategoria/${c.slug}/${s.slug}`} onClick={() => setDrawer(false)} className="flex min-h-11 items-center text-ink-soft">
                                      {s.name}
                                    </Link>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                  <div className="border-t border-line p-4 space-y-2">
                    <a
                      href={site.facebookUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center gap-2.5 rounded-2xl bg-[#1467d6] px-4 py-3 text-center text-sm font-semibold text-white shadow-sm transition hover:bg-[#1259bd]"
                    >
                      <FacebookIcon className="h-4 w-4" />
                      <span>Facebook общност ({site.facebookGroupName})</span>
                    </a>
                    <a href={site.phoneHref} className="flex items-center justify-center gap-2.5 rounded-2xl bg-sand py-2.5 text-sm font-semibold text-ink">
                      <Phone className="h-4 w-4 text-forest" aria-hidden />
                      {site.phone}
                    </a>
                    {/* The installed app has no address bar: this sends whatever page is open behind the menu. */}
                    <ShareButton
                      label="Сподели тази страница"
                      buttonClassName="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-sand py-2.5 text-sm font-semibold text-ink [&>svg]:text-forest"
                      menuClassName="left-0 bottom-full mb-2"
                    />
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </header>
  );
}
