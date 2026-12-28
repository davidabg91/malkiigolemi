import { Clock, Mail, MapPin, Phone, Store } from "lucide-react";
import Link from "next/link";
import type { ComponentType, ReactNode } from "react";
import { PageTitle } from "@/components/BandHeading";
import { GroupLink } from "@/components/group/GroupLink";
import { ShareButton } from "@/components/ShareButton";
import { Breadcrumbs, btn, FacebookIcon, ShopMark } from "@/components/ui";
import { formatPrice } from "@/lib/format";
import { COMPANY, DELIVERY_METHODS, FREE_SHIPPING_FROM, shippingFor, site, STORE } from "@/lib/site";

export function InfoPage({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
  return (
    <div className="container-shop max-w-3xl pt-6 sm:pt-8">
      <div className="flex items-start justify-between gap-3">
        <Breadcrumbs items={[{ label: title }]} />
        <ShareButton title={`${title} · ${site.name}`} className="-mt-2 shrink-0" />
      </div>
      <PageTitle className="mt-5">{title}</PageTitle>
      {lead && <p className="mt-4 text-lg text-ink-soft">{lead}</p>}
      <div className="mt-8 space-y-5 leading-relaxed text-ink-soft [&_h2]:mt-10 [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-ink [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-ink [&_ul]:space-y-2">
        {children}
      </div>
    </div>
  );
}

/** The trader's legal details (ЗЕТ чл. 4), for the terms, privacy policy and contacts. */
export function CompanyDetails() {
  const rows: [string, ReactNode][] = [
    ["Търговец", COMPANY.name],
    ["ЕИК", COMPANY.eik],
    ...(COMPANY.vatNumber ? ([["ДДС №", COMPANY.vatNumber]] as [string, ReactNode][]) : []),
    ["Седалище и адрес на управление", COMPANY.address],
    ["Управител", COMPANY.manager],
    ["Адрес на магазина", STORE.address],
    [
      "Имейл",
      <a key="e" href={`mailto:${site.email}`} className="font-medium text-ink underline underline-offset-2">
        {site.email}
      </a>,
    ],
    [
      "Телефон",
      <a key="p" href={site.phoneHref} className="font-medium text-ink underline underline-offset-2">
        {site.phone}
      </a>,
    ],
  ];
  return (
    <dl className="grid gap-x-6 gap-y-2 rounded-2xl border border-line bg-paper p-5 text-[0.95rem] sm:grid-cols-[auto_1fr]">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt>{k}</dt>
          <dd className="font-medium text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function DeliveryTable() {
  return (
    <div className="overflow-hidden rounded-card bg-paper shadow-soft">
      <table className="w-full text-left text-[0.95rem]">
        <thead className="bg-sand text-sm text-ink">
          <tr>
            <th scope="col" className="px-5 py-3 font-semibold">
              Начин
            </th>
            <th scope="col" className="px-5 py-3 font-semibold">
              Срок
            </th>
            <th scope="col" className="px-5 py-3 text-right font-semibold">
              Цена
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {DELIVERY_METHODS.map((d) => (
            <tr key={d.id}>
              <th scope="row" className="px-5 py-3.5 font-medium text-ink">
                {d.label}
              </th>
              <td className="px-5 py-3.5">{d.hint}</td>
              <td className="px-5 py-3.5 text-right font-semibold text-ink tabular-nums">{d.id === "store" ? "Безплатно" : d.id === "address" ? formatPrice(d.price) : `${formatPrice(shippingFor(d.id, 0))} · 0 € над ${formatPrice(FREE_SHIPPING_FROM)} с карта В САЙТА`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-line px-5 py-3 text-sm text-ink-soft">
        С Еконт цената се изчислява за всяка пратка по теглото и тарифата на куриера и може да се различава от посочената; точната сума виждаш в касата, преди да поръчаш.
      </p>
      <p className="border-t border-line px-5 py-3 text-sm text-ink-soft">
        Доставката до офис или автомат на всеки куриер е <strong className="font-semibold text-ink">безплатна за поръчки над {formatPrice(FREE_SHIPPING_FROM)}</strong>, платени с карта В САЙТА при поръчката. С наложен платеж (в брой или с карта при куриера) и до адрес доставката се плаща.
      </p>
      <p className="border-t border-line px-5 py-3 text-sm text-ink-soft">
        Продуктите с означение <strong className="font-semibold text-ink">„Безплатна доставка“</strong> се доставят безплатно с куриера, посочен на означението — до офис или автомат, а до адрес само когато
        това е написано при продукта — когато поръчката се плаща с карта В САЙТА. Безплатна е доставката на цялата поръчка, в която има такъв продукт. С наложен платеж или
        с друг куриер важат цените от таблицата.
      </p>
    </div>
  );
}

export function ContactCards() {
  const items: { icon: ComponentType<{ className?: string }>; label: string; value: string; href?: string; external?: boolean; group?: boolean }[] = [
    { icon: FacebookIcon, label: "Facebook група", value: site.facebookGroupName, group: true },
    { icon: Phone, label: "Телефон", value: site.phone, href: site.phoneHref },
    { icon: Mail, label: "Имейл", value: site.email, href: `mailto:${site.email}` },
    { icon: Store, label: "Магазин", value: STORE.address, href: STORE.mapsUrl, external: true },
    { icon: MapPin, label: "Доставка", value: site.address },
    { icon: Clock, label: "Работно време", value: site.workHours },
  ];
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {items.map(({ icon: Icon, label, value, href, external, group }) => (
        <li key={label} className="!ml-0 !list-none rounded-card bg-paper p-5 shadow-soft">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-sand text-cyan-700">
            <Icon className="h-5 w-5" />
          </span>
          <p className="mt-4 text-sm">{label}</p>
          {group ? (
            <GroupLink className="font-semibold text-ink hover:text-cyan-700 hover:underline">{value}</GroupLink>
          ) : href ? (
            <a
              href={href}
              target={external ? "_blank" : undefined}
              rel={external ? "noopener noreferrer" : undefined}
              className="font-semibold text-ink hover:text-cyan-700 hover:underline"
            >
              {value} {external && "➔"}
            </a>
          ) : (
            <p className="font-semibold text-ink">{value}</p>
          )}
        </li>
      ))}
    </ul>
  );
}

export function NotFoundView() {
  return (
    <div className="container-shop flex flex-col items-center py-24 text-center">
      <p className="flex items-center font-display text-[5.5rem] font-bold leading-none text-forest-deep sm:text-[8rem]">
        4<ShopMark className="mx-2 h-[0.78em] w-[0.78em] text-cyan-500" />4
      </p>
      <PageTitle center className="mt-6 w-full">
        Тази страница я няма на рафта
      </PageTitle>
      <p className="mt-4 max-w-md text-ink-soft">Може да е преместена или продуктът вече да не се предлага.</p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <Link href="/" className={btn.primary}>
          Към началото
        </Link>
        <Link href="/produkti" className={btn.ghost}>
          Всички продукти
        </Link>
      </div>
    </div>
  );
}
