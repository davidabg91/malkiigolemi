"use client";

import { Loader2 } from "lucide-react";
import { useActionState, useState } from "react";
import { saveFbShareSettingsForm } from "@/actions/fb-share";
import { FacebookIcon, btn } from "@/components/ui";

/** Админ → От Facebook: whether a new product goes up in the group by itself, and how the posting works. */
export function FbShareSettingsForm({ auto, gapMinutes, maxWaitHours }: { auto: boolean; gapMinutes: number; maxWaitHours: number }) {
  const [state, action, pending] = useActionState(saveFbShareSettingsForm, undefined);
  const [on, setOn] = useState(auto);

  return (
    <form action={action} className="rounded-card bg-paper p-5 shadow-soft sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
            <FacebookIcon className="h-5 w-5 text-forest" />
            Публикуване на продукти в групата
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-ink-soft">
            Бутонът „Публикувай в групата“ при всеки продукт (в админа и на страницата му в магазина) пуска пост със снимката, описанието, цената и линка към сайта. Пише го
            разширението, от профила, с който е влязъл във Facebook този Chrome.
          </p>
        </div>
      </div>

      <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-2xl border border-line p-4 transition has-[:checked]:border-forest has-[:checked]:bg-lime/25">
        <input type="checkbox" name="auto" checked={on} onChange={(e) => setOn(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[#33484b]" />
        <span>
          <span className="block font-medium">Публикувай новите продукти сами</span>
          <span className="text-sm text-ink-soft">
            При „Създай продукта“ отметката „Публикувай в групата във Facebook“ е включена. Може да се махне за отделен продукт. Скритите продукти не се публикуват.
          </span>
        </span>
      </label>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={btn.primary}>
          {pending && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
          Запази
        </button>
        {state?.ok && !pending && (
          <p role="status" className="text-sm font-semibold text-forest">
            Запазено
          </p>
        )}
      </div>

      <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-ink-soft">
        <li>Разширението проверява за нови постове на всеки 5 минути и веднага, щом натиснеш бутона в този Chrome. Отваря групата в малък прозорец и го затваря след поста.</li>
        <li>Между два поста изчаква поне {gapMinutes} минути. Ако добавиш много продукти наведнъж, те излизат един по един.</li>
        <li>Пост, който чака повече от {maxWaitHours} часа (Chrome с разширението е бил затворен), се отказва сам, за да не излезе след дни.</li>
        <li>Ако в полето за нов пост в групата вече има започнат текст, разширението не го пипа и отбелязва поста като неуспешен.</li>
      </ul>
    </form>
  );
}
