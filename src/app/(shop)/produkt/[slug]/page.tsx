import { PackageCheck, ShieldCheck, Truck, Undo2 } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ProductAdminActions } from "@/components/admin/ProductAdminActions";
import { ViewCount } from "@/components/admin/ProductViews";
import { BuyBox } from "@/components/product/AddToCart";
import { PixelViewContent } from "@/components/PixelEvents";
import { Carousel } from "@/components/product/Carousel";
import { ColorChoiceProvider, ProductPrice } from "@/components/product/ColorChoice";
import { ProductVisual } from "@/components/product/PackShot";
import { Badges, PhotoFoot, ProductCard, ProductStamp } from "@/components/product/ProductCard";
import { ProductZoom } from "@/components/product/ProductZoom";
import { RecentlyViewed } from "@/components/product/Recent";
import { ShareButton } from "@/components/ShareButton";
import { Reviews } from "@/components/product/Reviews";
import { ratingLabel, Stars } from "@/components/product/Stars";
import { DeliveryPill } from "@/components/product/DeliveryPill";
import { Breadcrumbs, SectionHeading } from "@/components/ui";
import { getSession } from "@/lib/auth";
import { deliveryState } from "@/lib/availability";
import { FREE_DELIVERY_CARD, freeDeliveriesOf, freeDeliveryLine, freeDeliveryNames, freeDeliveryWhere, freeDeliveryWith } from "@/lib/free-delivery";
import { priceRange } from "@/lib/product-colors";
import { getProduct } from "@/lib/queries";
import { absoluteUrl, breadcrumbJsonLd, jsonLdHtml, organizationId, productDescription, productImageUrl, productTitle, returnPolicy, schemaAvailability, shippingDetails } from "@/lib/seo";
import { FREE_SHIPPING_SHORT, ORIGIN_LABELS, site, WITHDRAWAL_DAYS } from "@/lib/site";

type Props = PageProps<"/produkt/[slug]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const data = await getProduct(slug);
  if (!data || !data.product.active || data.category?.active === false || data.parent?.active === false) {
    return { title: "Продуктът не е намерен", robots: { index: false } };
  }
  const { product, category } = data;
  const title = productTitle(product);
  const description = productDescription(product, category?.name);
  return {
    title,
    description,
    alternates: { canonical: `/produkt/${slug}` },
    // The share card: this product's own title, text and link (the picture comes from opengraph-image.tsx).
    openGraph: { type: "website", siteName: site.name, locale: "bg_BG", title, description, url: `/produkt/${slug}` },
  };
}

async function Content({ params }: Pick<Props, "params">) {
  const { slug } = await params;
  const [data, session] = await Promise.all([getProduct(slug), getSession()]);
  if (!data) notFound();
  const isAdmin = session?.role === "admin";
  if ((!data.product.active || data.category?.active === false || data.parent?.active === false) && !isAdmin) {
    notFound();
  }
  const { product, category, parent, related } = data;
  const { description, ...cardData } = product;
  const root = parent ?? category;
  const state = deliveryState(product);
  const free = freeDeliveriesOf(product);

  const crumbs = [
    ...(root ? [{ label: root.name, href: `/kategoria/${root.slug}` }] : []),
    ...(parent && category ? [{ label: category.name, href: `/kategoria/${parent.slug}/${category.slug}` }] : []),
    { label: product.name },
  ];

  const specs = [
    ["Марка", product.brand],
    ["Произход", product.origin ? (ORIGIN_LABELS[product.origin] ?? product.origin) : null],
    ["Разфасовка", product.unit],
    ["Артикулен №", product.sku],
  ].filter(([, v]) => v);

  const url = absoluteUrl(`/produkt/${product.slug}`);
  const offer = {
    "@type": "Offer",
    url,
    // What the page shows before a colour is chosen: the lowest price among the colours.
    price: (priceRange(product).min / 100).toFixed(2),
    priceCurrency: "EUR",
    availability: schemaAvailability(product),
    itemCondition: "https://schema.org/NewCondition",
    seller: { "@id": organizationId },
    shippingDetails: shippingDetails(product),
    hasMerchantReturnPolicy: returnPolicy(),
  };
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "Product",
      "@id": `${url}#product`,
      name: productTitle(product),
      url,
      sku: product.sku,
      mpn: product.sku,
      image: [productImageUrl(product)],
      description: description || productDescription(product, category?.name),
      category: [parent?.name, category?.name].filter(Boolean).join(" > ") || undefined,
      brand: { "@type": "Brand", name: product.brand ?? site.name },
      countryOfOrigin: product.origin && ORIGIN_LABELS[product.origin] ? ORIGIN_LABELS[product.origin] : undefined,
      color: product.colors.length ? product.colors.join(", ") : undefined,
      offers: offer,
      aggregateRating: product.reviewCount
        ? { "@type": "AggregateRating", ratingValue: product.rating, reviewCount: product.reviewCount, bestRating: 5, worstRating: 1 }
        : undefined,
    },
    breadcrumbJsonLd([
      ...(root ? [{ name: root.name, path: `/kategoria/${root.slug}` }] : []),
      ...(parent && category ? [{ name: category.name, path: `/kategoria/${parent.slug}/${category.slug}` }] : []),
      { name: product.name, path: `/produkt/${product.slug}` },
    ]),
  ];

  const isFull = Boolean(product.image && /\.(jpe?g|webp)$/i.test(product.image));

  return (
    <div className="space-y-16 sm:space-y-20">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdHtml(jsonLd)} />
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Breadcrumbs items={crumbs} />
          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2">
              <ViewCount id={product.id} words />
              <ProductAdminActions product={product} />
            </div>
          )}
        </div>
        <div className="mt-6 grid gap-8 lg:grid-cols-2 lg:gap-14">
          <div
            className="relative isolate grid aspect-square place-items-center overflow-hidden rounded-tile lg:sticky lg:top-44 lg:aspect-[1/0.95]"
            style={{ background: isFull ? "#efefed" : `color-mix(in srgb, ${product.color} 4%, #efefed)` }}
          >
            <ProductZoom label={product.name} zoomed={<ProductVisual product={product} size={1200} className="h-full w-full object-contain rounded-2xl" />}>
              <ProductVisual
                product={product}
                size={640}
                priority
                className={
                  isFull
                    ? "h-full w-full object-cover transition-transform duration-500 hover:scale-105"
                    : "h-[82%] w-[82%] animate-rise drop-shadow-[0_24px_24px_rgb(20_38_28/0.18)]"
                }
              />
            </ProductZoom>
            <div className="absolute left-5 top-5 scale-110 origin-top-left">
              <Badges product={cardData} />
            </div>
            <PhotoFoot product={product} large>
              <ProductStamp className="bottom-3 right-3 h-6 px-1.5 py-1 sm:bottom-4 sm:right-4 sm:h-7" />
            </PhotoFoot>
          </div>

          <div className="lg:py-4">
            <div className="flex items-center justify-between gap-3">
              <p className="min-w-0 truncate text-xs font-semibold uppercase tracking-[0.18em] text-forest">{product.brand}</p>
              <ShareButton url={url} title={productTitle(product)} className="shrink-0" />
            </div>
            <h1 className="mt-2 font-display text-3xl font-semibold leading-[1.12] tracking-tight sm:text-[2.4rem]">{product.name}</h1>
            <p className="mt-3 text-lg text-ink-soft">{product.unit}</p>
            {product.reviewCount ? (
              <a href="#otzivi" className="mt-2 inline-flex items-center gap-2 text-sm text-ink-soft hover:text-ink">
                <Stars value={product.rating ?? 0} />
                <span className="font-semibold text-ink tabular-nums">{ratingLabel(product.rating ?? 0)}</span>
                <span className="underline underline-offset-2">{product.reviewCount === 1 ? "1 отзив" : `${product.reviewCount} отзива`}</span>
              </a>
            ) : null}

            {/* The price follows the colour (or size) chosen in the buy box when that one has a price of its own. */}
            <ColorChoiceProvider product={cardData}>
              <ProductPrice product={cardData} />
              <div className="mt-7">
                <BuyBox product={cardData} />
              </div>
              <PixelViewContent id={cardData.id} sku={cardData.sku} name={cardData.name} price={cardData.price} />
            </ColorChoiceProvider>
            <p className="mt-4 flex">
              <DeliveryPill product={product} large>
                {state.kind === "available" && "Изпращаме до 24 часа"}
                {state.kind === "delivery" && (
                  <>
                    Срок за доставка: <strong className="font-bold">{product.deliveryTime}</strong>
                  </>
                )}
                {state.kind === "expected" && `${state.label} — може да се поръча отсега`}
              </DeliveryPill>
            </p>

            {free.length > 0 && (
              // The promise in full, next to the price: with whom, where to, and that it covers the whole order.
              <p className="mt-4 flex items-start gap-3 rounded-2xl bg-[#e4f6ea] px-4 py-3 text-sm text-[#14693a]">
                <Truck className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={1.9} aria-hidden />
                <span>
                  {free.length === 1 ? (
                    <strong className="block text-[0.95rem] font-bold">{freeDeliveryLine(free[0])}</strong>
                  ) : (
                    <>
                      <strong className="block text-[0.95rem] font-bold">Безплатна доставка {FREE_DELIVERY_CARD}</strong>
                      <span className="my-1 block">
                        {free.map((f) => (
                          <span key={f.courier} className="block">
                            · {freeDeliveryWith(f)} {freeDeliveryWhere(f)}
                          </span>
                        ))}
                      </span>
                    </>
                  )}
                  Избери {freeDeliveryNames(free)} и плащане с карта онлайн при поръчката и не плащаш доставка — за цялата поръчка, в която е този продукт.
                </span>
              </p>
            )}

            <ul className="mt-8 grid gap-3 sm:grid-cols-3">
              {[
                // A product that ships free says so just above; the shop's general "free from 25 €" would only confuse here.
                free.length > 0 ? { icon: Undo2, text: `Връщане до ${WITHDRAWAL_DAYS} дни` } : { icon: Truck, text: FREE_SHIPPING_SHORT },
                { icon: PackageCheck, text: "Преглед преди плащане" },
                { icon: ShieldCheck, text: "Оригинален внос" },
              ].map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-center gap-3 rounded-2xl bg-paper p-4 text-sm font-medium shadow-soft sm:flex-col sm:items-start">
                  <Icon className="h-5 w-5 shrink-0 text-forest" strokeWidth={1.75} aria-hidden />
                  {text}
                </li>
              ))}
            </ul>

            <div className="mt-10">
              <h2 className="font-display text-lg font-semibold">Описание</h2>
              <p className="mt-3 whitespace-pre-line leading-relaxed text-ink-soft">{description}</p>
            </div>

            <dl className="mt-8 divide-y divide-line border-y border-line">
              {specs.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 py-3 text-[0.95rem]">
                  <dt className="text-ink-soft">{k}</dt>
                  <dd className="text-right font-medium">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>

      <Suspense fallback={<div className="h-64 animate-pulse rounded-tile bg-sand" aria-hidden />}>
        <Reviews productId={product.id} slug={product.slug} />
      </Suspense>

      {related.length > 0 && (
        <section aria-labelledby="related-heading">
          <SectionHeading id="related-heading" title="Може да ти хареса още" />
          <Carousel label="Подобни продукти">
            {related.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </Carousel>
        </section>
      )}

      <RecentlyViewed current={cardData} />
    </div>
  );
}

function Skeleton() {
  return (
    <div className="space-y-6" aria-hidden>
      <div className="h-5 w-44 animate-pulse rounded-full bg-sand" />
      <div className="grid gap-8 lg:grid-cols-2 lg:gap-14">
        <div className="aspect-square animate-pulse rounded-tile bg-sand" />
        <div className="space-y-5 py-4">
          <div className="h-4 w-32 animate-pulse rounded-full bg-sand" />
          <div className="h-12 w-4/5 animate-pulse rounded-2xl bg-sand" />
          <div className="h-10 w-40 animate-pulse rounded-2xl bg-sand" />
          <div className="h-12 w-full animate-pulse rounded-full bg-sand" />
        </div>
      </div>
    </div>
  );
}

export default function ProductPage({ params }: Props) {
  return (
    <div className="container-shop pt-6 sm:pt-8">
      <Suspense fallback={<Skeleton />}>
        <Content params={params} />
      </Suspense>
    </div>
  );
}
