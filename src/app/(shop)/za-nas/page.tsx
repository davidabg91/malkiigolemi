import type { Metadata } from "next";
import { InfoPage } from "@/components/InfoPage";
import { FacebookIcon } from "@/components/ui";
import { pageMeta } from "@/lib/page-meta";
import { site, STORE } from "@/lib/site";

export const metadata: Metadata = pageMeta({
  title: "За нас",
  description: "Кои сме ние: онлайн магазинът на Facebook групата „Поръчки за малки и големи“ с над 30 000 членове и физически магазин в Плевен.",
  path: "/za-nas",
});

export default function Page() {
  return (
    <InfoPage
      title="За нас"
      lead="„Поръчки за малки и големи“ започна като любима Facebook група, а днес вече е вашият модерен онлайн магазин за качествени стоки за цялото семейство."
    >
      <p>
        Всичко започна в нашата Facebook общност с проста цел: да осигурим достъп до качествени продукти, вносни стоки, дрехи, козметика, храни и домашни потреби на честни цени. Благодарение на невероятната подкрепа и доверие от хиляди доволни членове, общността ни се разрасна до едно голямо семейство.
      </p>

      <div className="my-6 rounded-2xl border border-sky-200 bg-sky-50/60 p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#1467d6] text-white">
              <FacebookIcon className="h-5 w-5" />
            </span>
            <div>
              <p className="font-semibold text-ink">Нашата Facebook група</p>
              <p className="text-xs text-ink-soft">Над 30 000+ реални членове и ежедневни поръчки</p>
            </div>
          </div>
          <a
            href={site.facebookUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1467d6] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#1259bd]"
          >
            <span>Посетете групата</span>
          </a>
        </div>
      </div>

      <p>
        Създадохме този онлайн магазин, за да направим вашето пазаруване още по-лесно, бързо и сигурно. Вече не е необходимо да чакате одобрение на коментари — можете да поръчате любимите си артикули денонощно с няколко клика.
      </p>

      <p>
        Имаме и физически магазин в Плевен: {STORE.address}. Отворен е {site.workHours.split(" (")[0].toLowerCase()} и оттам можеш да вземеш поръчката си без такса.
      </p>

      <h2>Какво ни отличава</h2>
      <ul>
        <li>
          <strong>Проверено качество</strong> — подбираме само артикули, които сме изпробвали и препоръчваме с чисто сърце.
        </li>
        <li>
          <strong>Бърза доставка</strong> — поръчаното до 15:00 ч. в работен ден тръгва същия ден. Стоките, които поръчваме за теб, са отбелязани с „Доставка“ и срока си.
        </li>
        <li>
          <strong>Преглед преди плащане</strong> — с наложен платеж плащаш, след като прегледаш пратката, а с Еконт можеш и да пробваш стоката.
        </li>
        <li>
          <strong>Лично отношение</strong> — познавате ни от Facebook групата и знаете, че сме винаги насреща за съдействие.
        </li>
      </ul>
    </InfoPage>
  );
}
