import { BadgePercent, Headset, PackageCheck, ShieldCheck, Truck } from "lucide-react";
import { SnowCap } from "@/components/season/SnowCap";
import { SectionHeading } from "@/components/ui";

const BENEFITS = [
  { icon: Truck, title: "Доставка за 24 часа", text: "Изпращаме в деня на поръчката до офис, адрес или автомат." },
  { icon: PackageCheck, title: "Преглед преди плащане", text: "Отваряш пратката и плащаш само ако всичко е наред." },
  { icon: ShieldCheck, title: "Подбрана селекция", text: "Работим директно с производители от Италия и Гърция." },
  { icon: BadgePercent, title: "Цени за количество", text: "Купуваш повече — плащаш по-малко на брой." },
  { icon: Headset, title: "Жив човек на телефона", text: "Помагаме при въпроси и обемни поръчки за офиса." },
];

/**
 * „Пазаруване без изненади“: small tiles in the look of the category ones. On a phone the first takes the whole
 * width and the rest stand two by two, each with its name beside the icon; on a computer all five are in a row.
 */
export function Benefits() {
  return (
    <section aria-labelledby="why-heading">
      <SectionHeading id="why-heading" eyebrow="Поръчки за малки и големи" title="Пазаруване без изненади" />
      <ul className="snowy-rows grid grid-cols-2 gap-2.5 max-sm:-mx-1 sm:gap-4 lg:grid-cols-5">
        {BENEFITS.map(({ icon: Icon, title, text }, i) => (
          <li key={title} className="snowy grid first:col-span-2 lg:first:col-span-1">
            <div className="benefit-tile group grid grid-cols-[auto_1fr] content-start items-center gap-x-2 rounded-card p-3 transition-shadow duration-300 hover:shadow-lift sm:gap-x-3 sm:p-5 lg:block">
              <span className={`benefit-icon grid h-9 w-9 place-items-center rounded-xl transition-transform duration-300 ease-out-soft group-hover:-translate-y-0.5 sm:h-12 sm:w-12 sm:rounded-2xl ${i === 0 ? "row-span-2" : ""}`}>
                <Icon className="h-[1.15rem] w-[1.15rem] sm:h-6 sm:w-6" strokeWidth={1.75} aria-hidden />
              </span>
              <h3 className="text-[0.8rem] font-semibold leading-[1.2] sm:text-base sm:leading-snug lg:mt-4">{title}</h3>
              <p className={`text-xs leading-snug text-ink-soft sm:text-sm sm:leading-relaxed lg:mt-1.5 ${i === 0 ? "mt-0.5" : "col-span-2 mt-2"}`}>{text}</p>
            </div>
            <SnowCap />
          </li>
        ))}
      </ul>
    </section>
  );
}
