"use client";

import { Loader2, Power } from "lucide-react";
import { useState, useTransition } from "react";
import { setFbSwitch } from "@/actions/facebook";
import type { FbSwitch } from "@/lib/fb-switches";

/** A switch: the knob slides right and the track turns dark when on. */
const track =
  "relative h-7 w-12 shrink-0 rounded-full bg-line transition peer-checked:bg-forest peer-focus-visible:ring-2 peer-focus-visible:ring-forest peer-focus-visible:ring-offset-2 peer-disabled:opacity-60 after:absolute after:left-0.5 after:top-0.5 after:h-6 after:w-6 after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:after:translate-x-5";

const badge = (on: boolean | null) => `shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${on ? "bg-[#cdebd3] text-[#0f3d26]" : "bg-sand text-ink-soft"}`;

const SWITCHES: { key: FbSwitch; label: string; hint: string }[] = [
  { key: "orders", label: "Добавя заявките в поръчки сам", hint: "Коментар с ясна бройка влиза сам в поръчката на човека. Изключено: всичко чака теб в „За проверка“." },
  { key: "overStock", label: "Добавя и без наличност в сайта", hint: "За стока, която се поръчва след събирането: бройките излизат в „Колко да се поръча“. Изключено: заявките над наличността чакат теб." },
  { key: "reply", label: "Отговаря под коментара", hint: "След като вземе заявка, пише отговора (текстът е по-долу) под коментара във Facebook." },
  { key: "share", label: "Публикува новите продукти в групата", hint: "При „Създай продукта“ отметката „Публикувай в групата във Facebook“ е включена. Може да се махне за отделен продукт." },
];

/**
 * Админ → От Facebook: everything of the bot that is switched on and off, in one place, each with what it is now.
 * A switch is saved the moment it is flipped. Collecting by itself is switched in the extension, so it is only shown.
 */
export function FbSwitches({ values, collecting }: { values: Record<FbSwitch, boolean>; collecting: { on: boolean; detail: string } | null }) {
  const [on, setOn] = useState(values);
  const [saving, setSaving] = useState<FbSwitch | null>(null);
  const [failed, setFailed] = useState(false);
  const [, start] = useTransition();

  const flip = (key: FbSwitch, value: boolean) => {
    setOn((all) => ({ ...all, [key]: value }));
    setSaving(key);
    setFailed(false);
    start(async () => {
      try {
        await setFbSwitch(key, value);
      } catch {
        // Not saved: show what the server still has.
        setOn((all) => ({ ...all, [key]: !value }));
        setFailed(true);
      }
      setSaving(null);
    });
  };

  return (
    <section className="mb-6 rounded-card bg-paper shadow-soft" aria-label="Ключове на бота">
      <div className="px-5 pt-5 sm:px-6">
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
          <Power className="h-5 w-5 text-forest" aria-hidden />
          Какво прави ботът
        </h2>
        <p className="mt-1 text-sm text-ink-soft">Всичко, което се пуска и спира. Ключът се запазва веднага, щом го натиснеш.</p>
        {failed && (
          <p role="alert" className="mt-2 text-sm font-medium text-tomato">
            Не се запази. Опитай пак.
          </p>
        )}
      </div>
      <ul className="mt-4 grid border-t border-line sm:grid-cols-2 xl:grid-cols-5 [&>li]:border-b [&>li]:border-line sm:[&>li]:border-r xl:[&>li]:border-b-0 xl:[&>li:last-child]:border-r-0">
        <li className="p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <span className="font-semibold leading-snug">Събира коментарите сам</span>
            <span className={badge(collecting?.on ?? null)}>{collecting == null ? "Няма данни" : collecting.on ? "Включено" : "Изключено"}</span>
          </div>
          <p className="mt-2 text-sm text-ink-soft">
            {collecting?.on ? `${collecting.detail}. ` : ""}Този ключ е в самото разширение: натисни иконата му горе вдясно в Chrome и избери „Събирай автоматично“.
          </p>
        </li>
        {SWITCHES.map((s) => (
          <li key={s.key}>
            <label className="block h-full cursor-pointer p-4 transition hover:bg-sand/40 sm:p-5">
              <span className="flex items-start justify-between gap-3">
                <span className="font-semibold leading-snug">{s.label}</span>
                <input type="checkbox" checked={on[s.key]} disabled={saving === s.key} onChange={(e) => flip(s.key, e.target.checked)} className="peer sr-only" />
                <span className={track} aria-hidden />
              </span>
              <span className="mt-2 flex items-center gap-2">
                <span className={badge(on[s.key])}>{on[s.key] ? "Включено" : "Изключено"}</span>
                {saving === s.key && <Loader2 className="h-4 w-4 animate-spin text-ink-soft" aria-label="Запазва се" />}
              </span>
              <span className="mt-2 block text-sm text-ink-soft">{s.hint}</span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}
