"use client";

import { ArrowDown, Loader2, Power } from "lucide-react";
import { useState, useTransition } from "react";
import { setFbSwitch } from "@/actions/facebook";
import type { FbSwitch } from "@/lib/fb-switches";

/** A switch: the knob slides right and the track turns dark when on. */
const track =
  "relative h-7 w-12 shrink-0 rounded-full bg-line transition peer-checked:bg-forest peer-focus-visible:ring-2 peer-focus-visible:ring-forest peer-focus-visible:ring-offset-2 peer-disabled:opacity-60 after:absolute after:left-0.5 after:top-0.5 after:h-6 after:w-6 after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:after:translate-x-5";

const badge = (on: boolean | null) => `shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${on ? "bg-[#cdebd3] text-[#0f3d26]" : "bg-sand text-ink-soft"}`;
const circle = (on: boolean | null) => `grid h-9 w-9 shrink-0 place-items-center rounded-full text-base font-bold tabular-nums ${on ? "bg-forest text-cream" : "bg-sand text-ink-soft"}`;
const more = "inline-flex items-center gap-1 font-semibold text-forest hover:underline";

/**
 * The bot's switches in the order they are worth turning on, one at a time: what each does, what it needs to be on
 * before it, and where its texts are set (an id of a card lower on the page).
 */
const SWITCHES: { key: FbSwitch; label: string; does: string; needs: string; link?: { href: string; text: string } }[] = [
  {
    key: "orders",
    label: "Добавя заявките в поръчки сам",
    does: "Коментар с ясна бройка („2 бр“, „искам 1“) влиза сам в поръчката на човека. Изключено: ботът само събира, а ти добавяш всеки коментар от „За правене“.",
    needs: "Иска ботът да събира коментарите (1).",
  },
  {
    key: "overStock",
    label: "Добавя и без наличност в сайта",
    does: "За стока, която поръчваш от доставчика след събирането: бройките излизат в „Поръчай от доставчика“. Изключено: заявките над наличността чакат теб.",
    needs: "Работи само когато 2 е включено.",
  },
  {
    key: "notify",
    label: "Пише на човека при „Готова за взимане“",
    does: "Когато поръчката стане „Готова за взимане“ (сама, щом пристигне всичко, или с бутона в поръчката), ботът пише на човека в чата му във Facebook. Изключено: поръчката става готова, но никой не получава съобщение.",
    needs: "Не зависи от другите. Иска разширението да е инсталирано и Chrome да е отворен.",
    link: { href: "#fb-orders", text: "Текст на съобщението" },
  },
  {
    key: "reply",
    label: "Отговаря под коментара",
    does: "След като вземе заявка, ботът пише под коментара във Facebook, че е записана.",
    needs: "Отговаря само на заявки, които е добавил сам (2).",
    link: { href: "#fb-reply", text: "Текст на отговора" },
  },
  {
    key: "share",
    label: "Публикува новите продукти в групата",
    does: "Всеки нов продукт в сайта излиза и като пост в групата, със снимка, цена и линк. Изключено: пускаш пост само с бутона „Публикувай в групата“ при продукта.",
    needs: "Не зависи от другите. Иска само разширението да е инсталирано.",
    link: { href: "#fb-share", text: "Как работи публикуването" },
  },
];

/**
 * Админ → От Facebook, "Настройки": everything of the bot that is switched on and off, in one numbered list, each with
 * what it is now, so the admin can start with one and add the next another day. A switch is saved the moment it is
 * flipped. Collecting by itself is switched in the extension, so it is only shown.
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
          <Power className="h-5 w-5 shrink-0 text-forest" aria-hidden />
          Какво прави ботът сам
        </h2>
        <p className="mt-2 max-w-3xl text-[0.95rem]">
          Пускай нещата едно по едно, отгоре надолу: днес събирането, утре добавянето в поръчки, после отговорите. Всеки ключ се запазва веднага, щом го натиснеш, и важи от следващото пускане на бота.
        </p>
        {failed && (
          <p role="alert" className="mt-2 text-sm font-medium text-tomato">
            Не се запази. Опитай пак.
          </p>
        )}
      </div>
      <ol className="mt-4 divide-y divide-line border-t border-line">
        <li className="flex flex-wrap items-start gap-x-4 gap-y-2 px-5 py-4 sm:px-6">
          <span className={circle(collecting?.on ?? null)} aria-hidden>
            1
          </span>
          <div className="min-w-0 flex-1 basis-64">
            <p className="font-semibold">Събира коментарите сам</p>
            <p className="mt-0.5 text-sm text-ink-soft">
              През няколко минути ботът отваря групата, чете новите коментари и ги праща тук. Това е основата: без събиране няма какво да се добавя и на какво да се отговаря.
              {collecting?.on && ` Сега: ${collecting.detail}.`}
            </p>
            <p className="mt-1 text-sm">
              <span className="font-medium">Този ключ е в самото разширение:</span> натисни иконата му горе вдясно в Chrome и включи „Събирай автоматично“. Без него събираш на ръка, с кръглия бутон в групата.
            </p>
            <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <a href="#razshirenie" className={more}>
                Как се инсталира разширението <ArrowDown className="h-3.5 w-3.5" aria-hidden />
              </a>
              <a href="#fb-orders" className={more}>
                От кои дати събира <ArrowDown className="h-3.5 w-3.5" aria-hidden />
              </a>
            </p>
          </div>
          <span className={badge(collecting?.on ?? null)}>{collecting == null ? "Няма данни" : collecting.on ? "Включено" : "Изключено"}</span>
        </li>
        {SWITCHES.map((s, i) => (
          <li key={s.key} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-5 py-4 sm:px-6">
            <span className={circle(on[s.key])} aria-hidden>
              {i + 2}
            </span>
            <div className="min-w-0 flex-1 basis-64">
              <p className="font-semibold">{s.label}</p>
              <p className="mt-0.5 text-sm text-ink-soft">{s.does}</p>
              <p className="mt-1 text-sm font-medium">{s.needs}</p>
              {s.link && (
                <p className="mt-1.5 text-sm">
                  <a href={s.link.href} className={more}>
                    {s.link.text} <ArrowDown className="h-3.5 w-3.5" aria-hidden />
                  </a>
                </p>
              )}
            </div>
            <label className="flex cursor-pointer items-center gap-3">
              {saving === s.key && <Loader2 className="h-4 w-4 animate-spin text-ink-soft" aria-label="Запазва се" />}
              <span className={badge(on[s.key])}>{on[s.key] ? "Включено" : "Изключено"}</span>
              <input type="checkbox" checked={on[s.key]} disabled={saving === s.key} onChange={(e) => flip(s.key, e.target.checked)} aria-label={s.label} className="peer sr-only" />
              <span className={track} aria-hidden />
            </label>
          </li>
        ))}
      </ol>
    </section>
  );
}
