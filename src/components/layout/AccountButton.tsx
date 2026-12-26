"use client";

import { ArrowRight, ClipboardPaste, LayoutDashboard, MessagesSquare, QrCode, ReceiptText, Undo2, User, UserRound } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { adminAlertsAction } from "@/actions/admin-alerts";
import type { AdminAlerts } from "@/lib/admin-alerts";
import { TabBadge } from "./PhoneBar";

const iconBtn = "relative grid h-[2.4rem] w-[2.4rem] shrink-0 place-items-center md:h-12 md:w-12 rounded-full text-ink transition raised hover:brightness-[0.97] active:scale-95";

/** What waits in the admin panel, kept up to date for the profile button in the header and the one in the phone's bar. */
export function useAdminAlerts(initial: AdminAlerts | null) {
  const [alerts, setAlerts] = useState(initial);

  // A new value from the server (after a refresh) wins over the last one fetched here.
  const [synced, setSynced] = useState(initial);
  if (initial !== synced) {
    setSynced(initial);
    setAlerts(initial);
  }

  const load = async () => {
    const next = await adminAlertsAction().catch(() => null);
    if (next) setAlerts(next);
  };
  const reload = useEffectEvent(load);

  // The header stays mounted between pages, so the counts are refreshed when the tab comes back and every two minutes.
  const isAdmin = initial !== null;
  useEffect(() => {
    if (!isAdmin) return;
    const onVisible = () => document.visibilityState === "visible" && reload();
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(() => document.visibilityState === "visible" && reload(), 120_000);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [isAdmin]);

  return { alerts, reload: load };
}

/**
 * The profile button, in the header or (`tab`) in the phone's bar. For an admin it also carries what is waiting in the
 * admin panel: a red count, and a click opens a small bubble listing new orders, shop payments, withdrawals and Facebook claims.
 */
export function AccountButton({ alerts, reload, tab = false }: { alerts: AdminAlerts | null; reload: () => void; tab?: boolean }) {
  if (alerts) return <AdminAccountButton alerts={alerts} reload={reload} tab={tab} />;
  return tab ? (
    <Link href="/profil" className="phone-tab" aria-label="Моят профил">
      <span className="phone-tab-icon">
        <UserRound strokeWidth={2.1} aria-hidden />
      </span>
      Профил
    </Link>
  ) : (
    <Link href="/profil" className={iconBtn} aria-label="Моят профил">
      <User className="h-[22px] w-[22px]" strokeWidth={2} />
    </Link>
  );
}

function AdminAccountButton({ alerts, reload, tab }: { alerts: AdminAlerts; reload: () => void; tab: boolean }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);

  const onKey = useEffectEvent((e: KeyboardEvent) => e.key === "Escape" && setOpen(false));
  const onDown = useEffectEvent((e: PointerEvent) => {
    if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
  });
  useEffect(() => {
    if (!open) return;
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  const hot = alerts.total > 0;
  const rows = [
    { href: "/admin/porachki?status=new", label: "Нови поръчки", hint: "от сайта, чакат потвърждение", n: alerts.newOrders, icon: ReceiptText },
    { href: "/admin/chat", label: "Чат с клиенти", hint: "чакат отговор", n: alerts.chats, icon: MessagesSquare },
    { href: "/admin/plashtaniya", label: "Плащания в магазина", hint: "получени през QR кода", n: alerts.storePayments, icon: QrCode },
    { href: "/admin/otkazi", label: "Откази от договор", hint: "за обработка", n: alerts.withdrawals, icon: Undo2 },
    { href: "/admin/facebook", label: "Заявки от Facebook", hint: "неоформени коментари", n: alerts.fbClaims, icon: ClipboardPaste },
  ];

  return (
    <div ref={rootRef} className={tab ? "contents" : "relative"}>
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          if (!open) reload();
        }}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={hot ? `Профил и админ известия: ${alerts.total}` : "Профил и админ панел"}
        className={tab ? "phone-tab" : iconBtn}
      >
        {tab ? (
          <>
            <span className="phone-tab-icon">
              <UserRound strokeWidth={2.1} aria-hidden />
              <TabBadge n={alerts.total} />
            </span>
            Профил
          </>
        ) : (
          <UserRound className="h-[22px] w-[22px]" strokeWidth={2} />
        )}
        {hot && !tab && (
          <span className="pointer-events-none absolute -right-1 -top-1 grid place-items-center">
            <span className="absolute h-5 w-5 rounded-full bg-tomato/60 motion-safe:animate-ping" aria-hidden />
            <span className="relative grid h-5 min-w-5 place-items-center rounded-full bg-tomato px-1 text-[0.68rem] font-bold leading-none text-white shadow-sm tabular-nums">
              {alerts.total > 99 ? "99+" : alerts.total}
            </span>
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            id={panelId}
            initial={{ opacity: 0, y: tab ? 6 : -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: tab ? 4 : -4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            style={{ transformOrigin: tab ? "bottom right" : "top right" }}
            // In the phone's bar it opens upwards and is as wide as the bar.
            className={`absolute z-50 rounded-3xl border border-line bg-paper p-2 text-left shadow-lift ${
              tab ? "phone-panel inset-x-0 bottom-[calc(100%+0.8rem)] max-h-[calc(100dvh-9rem)] overflow-y-auto overscroll-contain" : "right-0 top-full mt-3 w-80"
            }`}
          >
            {/* The bubble's tail, pointing at the icon. */}
            {!tab && <span className="absolute -top-[7px] right-4 h-3.5 w-3.5 rotate-45 rounded-tl-[4px] border-l border-t border-line bg-paper" aria-hidden />}

            <div className="flex items-center justify-between gap-3 px-3 pb-2 pt-2.5">
              <p className="font-display text-[0.95rem] font-semibold">Известия</p>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${hot ? "bg-tomato/10 text-tomato" : "bg-sand text-ink-soft"}`}
              >
                {hot ? `${alerts.total} ${alerts.total === 1 ? "ново" : "нови"}` : "Всичко е наред"}
              </span>
            </div>

            <ul className="space-y-0.5">
              {rows.map(({ href, label, hint, n, icon: Icon }) => (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={() => setOpen(false)}
                    className="group flex items-center gap-3 rounded-2xl px-3 py-2.5 transition hover:bg-sand"
                  >
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${n > 0 ? "bg-tomato/10 text-tomato" : "bg-sand text-ink-soft"}`}>
                      <Icon className="h-[18px] w-[18px]" strokeWidth={1.8} aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-ink">{label}</span>
                      <span className="block text-xs text-ink-soft">{n > 0 ? hint : "няма нови"}</span>
                    </span>
                    <span
                      className={`grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-xs font-bold tabular-nums ${n > 0 ? "bg-tomato text-white" : "bg-sand text-ink-soft"}`}
                    >
                      {n}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>

            <div className="mt-1.5 grid grid-cols-2 gap-1.5 border-t border-line px-1 pt-2.5 pb-1">
              <Link
                href="/profil"
                onClick={() => setOpen(false)}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-line text-sm font-semibold transition hover:border-ink"
              >
                <User className="h-4 w-4" aria-hidden />
                Профил
              </Link>
              <Link
                href="/admin/produkti"
                onClick={() => setOpen(false)}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-forest text-sm font-semibold text-white transition hover:bg-forest-deep"
              >
                <LayoutDashboard className="h-4 w-4" aria-hidden />
                Админ
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
