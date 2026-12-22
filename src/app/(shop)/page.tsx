import { ArrowRight, BadgePercent, Headset, PackageCheck, ShieldCheck, Truck } from "lucide-react";
import Link from "next/link";
import { Bento } from "@/components/home/Bento";
import { BrandMarquee } from "@/components/home/BrandMarquee";
import { FacebookSection } from "@/components/home/FacebookSection";
import { OriginTabs } from "@/components/home/OriginTabs";
import { PromoRibbon } from "@/components/home/PromoRibbon";
import { RegisterBanner } from "@/components/home/RegisterBanner";
import { FirGarland } from "@/components/season/FirGarland";
import { SnowCap } from "@/components/season/SnowCap";
import { Snowy } from "@/components/season/Snowy";
import { Carousel } from "@/components/product/Carousel";
import { ProductVisual } from "@/components/product/PackShot";
import { ProductCard } from "@/components/product/ProductCard";
import { btn, SectionHeading } from "@/components/ui";
import { formatPrice } from "@/lib/format";
import { getCategoryShowcase, getCategoryTree, getHomeData } from "@/lib/queries";
import { getMostWanted } from "@/lib/recommend";
import { getSeason } from "@/lib/season-settings";
import { jsonLdHtml, organizationJsonLd, storeJsonLd, websiteJsonLd } from "@/lib/seo";
import { originFlag, originLabel } from "@/lib/countries";
import type { Metadata } from "next";

export const metadata: Metadata = { alternates: { canonical: "/" } };

const BENEFITS = [
  { icon: Truck, title: "Доставка за 24 часа", text: "Изпращаме в деня на поръчката до офис, адрес или автомат." },
  { icon: PackageCheck, title: "Преглед преди плащане", text: "Отваряш пратката и плащаш само ако всичко е наред." },
  { icon: ShieldCheck, title: "Подбрана селекция", text: "Работим директно с производители от Италия и Гърция." },
  { icon: BadgePercent, title: "Цени за количество", text: "Купуваш повече — плащаш по-малко на брой." },
  { icon: Headset, title: "Жив човек на телефона", text: "Помагаме при въпроси и обемни поръчки за офиса." },
];

// Shown on phones too: there the header has no "Нови продукти" link, so this is the way in.
const seeAll = "inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-sm font-semibold text-forest hover:underline sm:gap-1.5 sm:text-base";

export default async function HomePage() {
  const [tree, showcase, home, wanted, season] = await Promise.all([
    getCategoryTree(),
    getCategoryShowcase(),
    getHomeData(),
    getMostWanted(),
    getSeason(),
  ]);

  return (
    <div className="container-shop space-y-16 pt-1 sm:space-y-24 sm:pt-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdHtml([organizationJsonLd(), storeJsonLd(), websiteJsonLd()])} />
      <div>
        {/* Only categories with something on sale in them. */}
        <Bento tree={tree.filter((c) => c.count > 0)} showcase={showcase} />
        {season.active && (
          <div className="xmas-foot" aria-hidden>
            {/* eslint-disable @next/next/no-img-element -- made by scripts/xmas-foot/make.py, sized by christmas.css */}
            <img src="/xmas-cone-400.webp" alt="" width={684} height={620} loading="lazy" decoding="async" />
            <img src="/xmas-gift.webp" alt="" width={615} height={770} loading="lazy" decoding="async" />
            {/* eslint-enable @next/next/no-img-element */}
          </div>
        )}
      </div>

      {wanted.length > 0 && (
        <section aria-labelledby="wanted-heading">
          <SectionHeading id="wanted-heading" eyebrow="Какво разглеждат клиентите" title="Най-търсени" />
          <Carousel label="Най-търсени продукти">
            {wanted.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </Carousel>
        </section>
      )}

      <PromoRibbon products={home.promo} />

      {home.bulk.length > 0 && (
        <Snowy wide>
        <section className="relative isolate overflow-hidden rounded-tile bg-forest-deep px-6 py-10 text-cream sm:px-10 sm:py-14" aria-labelledby="bulk-heading">
          <span className="absolute -right-24 -top-24 -z-10 h-80 w-80 rounded-full bg-forest" aria-hidden />
          <span className="absolute -bottom-32 left-1/3 -z-10 h-72 w-72 rounded-full bg-lime/10" aria-hidden />
          <div className="grid items-center gap-10 lg:grid-cols-[1fr_1.5fr]">
            <div>
              <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-lime">Зареди за месеца</p>
              <h2 id="bulk-heading" className="font-display text-3xl font-semibold leading-[1.1] tracking-tight sm:text-4xl">
                Купи повече, <span className="text-lime">плати по-малко</span>
              </h2>
              <p className="mt-4 max-w-md text-cream/75">
                Любимите продукти идват с по-добра цена, когато вземеш няколко броя. Отстъпката се прилага автоматично в количката.
              </p>
              <Link href="/promo" className={`${btn.lime} mt-7`}>
                Виж всички оферти
                <ArrowRight className="h-[18px] w-[18px]" />
              </Link>
            </div>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {home.bulk.map((p) => (
                <li key={p.id} className="min-w-0">
                  <Link href={`/produkt/${p.slug}`} className="group flex h-full flex-col rounded-3xl bg-cream/[0.07] p-4 ring-1 ring-cream/10 backdrop-blur transition hover:bg-cream/[0.12]">
                    <ProductVisual product={p} size={128} className="mx-auto h-32 w-28 max-w-full transition-transform duration-500 ease-out-soft group-hover:-rotate-3 group-hover:scale-105" />
                    <p className="mt-3 line-clamp-2 text-sm font-medium leading-snug">{p.name}</p>
                    <p className="mt-auto pt-3 text-xs text-cream/60">от {p.bulkMinQty} бр</p>
                    {/* One under the other: side by side they run out of the narrow card on a phone. */}
                    <p className="mt-0.5 flex flex-col whitespace-nowrap leading-tight">
                      <span className="text-xs text-cream/60 line-through tabular-nums">{formatPrice(p.price)}</span>
                      <span className="text-lg font-bold text-lime tabular-nums">{formatPrice(p.bulkPrice ?? p.price)}</span>
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
        </Snowy>
      )}

      {home.fresh.length > 0 && (
        <section aria-labelledby="new-heading">
          <SectionHeading
            id="new-heading"
            eyebrow="Току-що пристигнали"
            title="Ново в магазина"
            action={
              <Link href="/novi" className={seeAll}>
                Всички нови <ArrowRight className="h-4 w-4" />
              </Link>
            }
          />
          {/* More new products than one row holds on a computer: they stand two high. */}
          <Carousel label="Нови продукти" autoplay rows={home.fresh.length > 5 ? 2 : 1}>
            {home.fresh.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </Carousel>
        </section>
      )}

      <OriginTabs
        tabs={home.byOrigin.map((o) => ({
          id: o.origin,
          label: originLabel(o.origin),
          flag: originFlag(o.origin),
          blurb: `${o.count} продукта с произход ${originLabel(o.origin)}.`,
          products: o.products,
        }))}
      />

      {/* At Christmas a fir garland with cones and berries hangs along the top of this panel; the next
          one gets snow and a string of lights. */}
      <div className="grid gap-6 lg:grid-cols-2 lg:gap-10">
        <div className="xmas-fir-wrap grid">
          <RegisterBanner />
          <FirGarland />
        </div>
        <Snowy wide lights className="grid">
          <FacebookSection />
        </Snowy>
      </div>

      <section aria-labelledby="why-heading">
        <SectionHeading id="why-heading" eyebrow="Поръчки за малки и големи" title="Пазаруване без изненади" />
        <ul className="snowy-rows grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-5">
          {BENEFITS.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className={`snowy rounded-card p-6 ${i === 0 ? "bg-lime" : "bg-paper shadow-soft"}`}>
              <span className={`grid h-12 w-12 place-items-center rounded-2xl ${i === 0 ? "bg-ink text-lime" : "bg-sand text-forest"}`}>
                <Icon className="h-6 w-6" strokeWidth={1.75} aria-hidden />
              </span>
              <h3 className="mt-5 font-semibold leading-snug">{title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{text}</p>
              <SnowCap />
            </li>
          ))}
        </ul>
      </section>

      <BrandMarquee brands={home.brands} />
    </div>
  );
}
