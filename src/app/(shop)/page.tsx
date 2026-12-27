import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { BandHeading } from "@/components/BandHeading";
import { Benefits } from "@/components/home/Benefits";
import { Bento } from "@/components/home/Bento";
import { BrandMarquee } from "@/components/home/BrandMarquee";
import { BulkPanel } from "@/components/home/BulkPanel";
import { FacebookSection } from "@/components/home/FacebookSection";
import { OriginTabs } from "@/components/home/OriginTabs";
import { PromoRibbon } from "@/components/home/PromoRibbon";
import { RegisterBanner } from "@/components/home/RegisterBanner";
import { FirGarland } from "@/components/season/FirGarland";
import { Snowy } from "@/components/season/Snowy";
import { Carousel } from "@/components/product/Carousel";
import { ProductCard } from "@/components/product/ProductCard";
import { getCategoryShowcase, getCategoryTree, getHomeData } from "@/lib/queries";
import { getMostWanted } from "@/lib/recommend";
import { getSeason } from "@/lib/season-settings";
import { jsonLdHtml, organizationJsonLd, storeJsonLd, websiteJsonLd } from "@/lib/seo";
import { originFlag, originLabel } from "@/lib/countries";
import type { Metadata } from "next";

export const metadata: Metadata = { alternates: { canonical: "/" } };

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
            {/* eslint-disable @next/next/no-img-element -- made by scripts/xmas-corners and scripts/xmas-foot, sized by christmas.css */}
            <img src="/xmas-cone-400.webp" alt="" width={684} height={620} loading="lazy" decoding="async" />
            <img src="/xmas-gift.webp" alt="" width={615} height={770} loading="lazy" decoding="async" />
            {/* eslint-enable @next/next/no-img-element */}
          </div>
        )}
      </div>

      {wanted.length > 0 && (
        <section aria-labelledby="wanted-heading">
          <BandHeading id="wanted-heading" eyebrow="Какво разглеждат клиентите" title="Най-търсени" />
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
          <BulkPanel products={home.bulk} />
        </Snowy>
      )}

      {home.fresh.length > 0 && (
        <section aria-labelledby="new-heading">
          <BandHeading
            id="new-heading"
            eyebrow="Току-що пристигнали"
            title="Ново в магазина"
            action={
              <Link href="/novi" className={seeAll}>
                <span>
                  Всички<span className="max-sm:sr-only"> нови</span>
                </span>
                <ArrowRight className="h-4 w-4" />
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

      <Benefits />

      <BrandMarquee brands={home.brands} />
    </div>
  );
}
