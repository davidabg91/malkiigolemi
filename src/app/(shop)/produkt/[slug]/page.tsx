import { Check, ChevronRight, Truck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ProductAdminActions } from "@/components/admin/ProductAdminActions";
import { ViewCount } from "@/components/admin/ProductViews";
import { BandHeading } from "@/components/BandHeading";
import { BackLink } from "@/components/product/BackLink";
import { CardDelivery, FastTruck } from "@/components/product/CardDelivery";
import { PixelViewContent } from "@/components/PixelEvents";
import { Carousel } from "@/components/product/Carousel";
import { Description } from "@/components/product/Description";
import { PhotoBackdrop, ProductVisual } from "@/components/product/PackShot";
import { Badges, PhotoFoot, ProductCard, ProductStamp } from "@/components/product/ProductCard";
import { WishlistButton } from "@/components/product/AddToCart";
import { ProductBuy } from "@/components/product/ProductBuy";
import { Explore } from "@/components/product/Explore";
import { ProductGallery } from "@/components/product/ProductGallery";
import { RecentlyViewed } from "@/components/product/Recent";
import { ShareButton } from "@/components/ShareButton";
import { Reviews } from "@/components/product/Reviews";
import { ratingLabel, Stars } from "@/components/product/Stars";
import { Breadcrumbs } from "@/components/ui";
import { getSession } from "@/lib/auth";
import { deliveryState } from "@/lib/availability";
import { FREE_DELIVERY_CARD, freeDeliveriesOf, freeDeliveryLine, freeDeliveryNames, freeDeliveryWhere, freeDeliveryWith } from "@/lib/free-delivery";
import { getProduct, RELATED } from "@/lib/queries";
import { descriptionParts, isLongText } from "@/lib/rich-text";
import { withoutPriceLines } from "@/lib/search-text";
import { absoluteUrl, breadcrumbJsonLd, cleanDescription, jsonLdHtml, lowestPrice, organizationId, productDescription, productImageUrl, productPageTitle, productTitle, realColors, returnPolicy, schemaAvailability, shareCardUrl, shippingDetails } from "@/lib/seo";
import { relatedFromElsewhere } from "@/lib/recommend";
import { originLabel } from "@/lib/countries";
import { FREE_SHIPPING_SHORT, site, WITHDRAWAL_DAYS } from "@/lib/site";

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
    // Without the shop's name after it: that would push the end of most names out of what Google shows.
    title: { absolute: productPageTitle(product) },
    description,
    alternates: { canonical: `/produkt/${slug}` },
    // The share card: this product's own title, text, link and picture (drawn by opengraph-image.tsx). The picture is
    // named here, because the address Next gives that file stays the same when the price changes.
    openGraph: {
      type: "website",
      siteName: site.name,
      locale: "bg_BG",
      title,
      description,
      url: `/produkt/${slug}`,
      images: [{ url: shareCardUrl(product), width: 1200, height: 630, type: "image/png", alt: title }],
    },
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
  // The rest of a small category's row comes from the categories near it and from what is opened most.
  const others = [...related, ...(await relatedFromElsewhere(product.categoryId, RELATED - related.length))];
  const { description: written, images, ...cardData } = product;
  // A price typed in the text stays behind when the real one changes; the page shows the real one itself.
  const description = withoutPriceLines(written);
  const colors = realColors(product.colors);
  const root = parent ?? category;
  const state = deliveryState(product);
  const free = freeDeliveriesOf(product);

  const crumbs = [
    ...(root ? [{ label: root.name, href: `/kategoria/${root.slug}` }] : []),
    ...(parent && category ? [{ label: category.name, href: `/kategoria/${parent.slug}/${category.slug}` }] : []),
    { label: product.name },
  ];

  // The size or weight, when it says something: "1 бр" is every product.
  const unit = /^1\s*бр\.?$/i.test(product.unit.trim()) ? "" : product.unit;
  const specs = [
    ["Марка", product.brand],
    ["Произход", product.origin ? originLabel(product.origin) : null],
    ["Разфасовка", unit],
    ["Артикулен №", product.sku],
  ].filter(([, v]) => v);

  const url = absoluteUrl(`/produkt/${product.slug}`);
  const offer = {
    "@type": "Offer",
    url,
    // What the page shows before a colour is chosen: the lowest price among the colours.
    price: (lowestPrice(product).price / 100).toFixed(2),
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
      gtin: product.gtin ?? undefined,
      image: [productImageUrl(product), ...images.map(absoluteUrl)],
      description: cleanDescription(description) || productDescription(product, category?.name),
      category: [parent?.name, category?.name].filter(Boolean).join(" > ") || undefined,
      brand: product.brand ? { "@type": "Brand", name: product.brand } : undefined,
      countryOfOrigin: product.origin ? originLabel(product.origin) : undefined,
      color: colors.length ? colors.join(", ") : undefined,
      offers: offer,
      aggregateRating: product.reviewCount
        ? { "@type": "AggregateRating", ratingValue: product.rating, reviewCount: product.reviewCount, bestRating: 5, worstRating: 1 }
        : undefined,
    },
    breadcrumbJsonLd([
      ...(root ? [{ name: root.name, path: `/kategoria/${root.slug}` }] : []),
      ...(parent && category ? [{ name: category.name, path: `/kategoria/${parent.slug}/${category.slug}` }] : []),
      { name: productTitle(product), path: `/produkt/${product.slug}` },
    ]),
  ];

  // The main photo (or the drawn pack, when there is none) and then the rest.
  const photos = [product.image, ...images];
  const isFullPhoto = (src: string | null) => Boolean(src && /\.(jpe?g|webp)$/i.test(src));

  return (
    <div className="space-y-2.5 lg:space-y-20">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdHtml(jsonLd)} />
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3 max-lg:w-full">
            <BackLink href={crumbs.findLast((c) => "href" in c)?.href ?? "/produkti"} />
            <Breadcrumbs items={crumbs} slim />
          </div>
          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2">
              <ViewCount id={product.id} words />
              <ProductAdminActions product={product} />
            </div>
          )}
        </div>
        <div className="mt-3 lg:mt-6 lg:grid lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:gap-x-10">
          {/* The photo stays in view beside the texts, inside this column only: not over the row of products under it. */}
          <div className="min-w-0 lg:row-span-2">
            <ProductGallery
              label={product.name}
              slides={photos.map((image, i) => {
                const photo = { ...product, image, name: i === 0 ? product.name : `${product.name} – снимка ${i + 1}` };
                const full = isFullPhoto(image);
                return {
                  key: image ?? "pack",
                  background: full ? "#efefed" : `color-mix(in srgb, ${product.color} 4%, #efefed)`,
                  photo: (
                    <>
                      {full && image && <PhotoBackdrop src={image} />}
                      <ProductVisual
                        product={photo}
                        size={640}
                        sizes="(min-width: 1024px) 620px, 100vw"
                        priority={i === 0}
                        className={
                          full
                            ? "relative col-start-1 row-start-1 h-full w-full object-contain"
                            : "h-[82%] w-[82%] animate-settle drop-shadow-[0_24px_24px_rgb(20_38_28/0.18)]"
                        }
                      />
                    </>
                  ),
                  thumb: <ProductVisual product={photo} size={96} className={full ? "h-full w-full" : "h-[86%] w-[86%]"} />,
                  zoomed: <ProductVisual product={photo} size={1200} sizes="100vw" className="h-full w-full object-contain rounded-2xl" />,
                };
              })}
            >
              <div className="absolute left-3 top-3 origin-top-left lg:left-5 lg:top-5 lg:scale-110">
                <Badges product={cardData} />
              </div>
              <WishlistButton product={cardData} className="photo-heart absolute right-3 top-3 z-[2] lg:hidden" />
              <PhotoFoot product={product} large>
                <ProductStamp className="bottom-3 right-3 h-6 px-1.5 py-1 sm:bottom-4 sm:right-4 sm:h-7" />
              </PhotoFoot>
            </ProductGallery>
          </div>

          <div className="space-y-2.5 lg:space-y-5">
            <div className="sheet">
              <h1 className="text-[1.3rem] font-bold leading-snug tracking-tight sm:text-2xl lg:text-[2rem] lg:leading-[1.15]">{product.name}</h1>
              <div className="mt-2.5 flex items-center justify-between gap-3">
                {product.reviewCount ? (
                  <a href="#otzivi" className="inline-flex min-w-0 items-center gap-1.5 text-sm text-ink-soft hover:text-ink">
                    <Stars value={product.rating ?? 0} />
                    <span className="font-semibold text-ink tabular-nums">{ratingLabel(product.rating ?? 0)}</span>
                    <span className="truncate underline underline-offset-2">{product.reviewCount === 1 ? "1 отзив" : `${product.reviewCount} отзива`}</span>
                  </a>
                ) : (
                  <p className="min-w-0 truncate text-sm text-ink-soft">{[product.brand, unit].filter(Boolean).join(" · ") || `Арт. № ${product.sku}`}</p>
                )}
                <ShareButton
                  url={url}
                  title={productTitle(product)}
                  className="shrink-0"
                  buttonClassName="inline-flex h-9 items-center gap-1.5 rounded-full bg-sand px-3.5 text-sm font-semibold transition hover:bg-line active:scale-95"
                />
              </div>

              <ProductBuy product={cardData} delivery={<CardDelivery product={product} />} />
              <PixelViewContent id={cardData.id} sku={cardData.sku} name={cardData.name} price={cardData.price} />

              {product.brand && product.brandSlug && (
                <Link
                  href={`/marka/${product.brandSlug}`}
                  className="mt-4 flex min-h-12 items-center justify-between gap-3 rounded-2xl border border-line px-4 py-2 transition hover:border-ink"
                >
                  <span className="min-w-0 truncate font-bold">{product.brand}</span>
                  <span className="flex shrink-0 items-center gap-1 text-sm text-ink-soft">
                    Всичко от марката
                    <ChevronRight className="h-4 w-4" aria-hidden />
                  </span>
                </Link>
              )}
            </div>

            <section className="sheet" aria-labelledby="delivery-heading">
              <h2 id="delivery-heading" className="text-lg font-bold">
                Доставка
              </h2>
              <p className="mt-3 flex items-center gap-3 text-[0.95rem]">
                <FastTruck className="w-7 shrink-0 text-tomato" />
                <span>
                  {state.kind === "soldout" && "В момента е изчерпан и не може да се поръча"}
                  {state.kind === "available" && "Изпращаме до 24 часа"}
                  {state.kind === "delivery" && (
                    <>
                      Срок за доставка: <strong className="font-bold">{product.deliveryTime}</strong>
                    </>
                  )}
                  {state.kind === "expected" && `${state.label} — може да се поръча отсега`}
                </span>
              </p>

              {free.length > 0 ? (
                // The promise in full: with whom, where to, and that it covers the whole order.
                <p className="mt-3 flex items-start gap-3 rounded-2xl bg-[#e4f6ea] px-4 py-3 text-sm text-[#14693a]">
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
                    Избери {freeDeliveryNames(free)} и плащане с карта В САЙТА при поръчката и не плащаш доставка — за цялата поръчка, в която е този продукт.
                  </span>
                </p>
              ) : (
                // A product that ships free says so; the shop's general "free from 25 €" would only confuse there.
                <p className="mt-1.5 pl-10 text-sm font-semibold text-[#15803d]">{FREE_SHIPPING_SHORT}</p>
              )}
              <Link href="/dostavka" className="mt-3 flex min-h-11 items-center justify-center rounded-full bg-sand px-4 text-sm font-semibold transition hover:bg-line">
                Виж начините за доставка
              </Link>

              <h2 className="mt-5 text-lg font-bold">Информация</h2>
              <ul className="mt-2.5 space-y-2 text-[0.95rem]">
                {[`Връщане до ${WITHDRAWAL_DAYS} дни`, "Преглед преди плащане", "Оригинален внос"].map((text) => (
                  <li key={text} className="flex items-center gap-3">
                    <Check className="h-4 w-4 shrink-0 text-[#15803d]" strokeWidth={3} aria-hidden />
                    {text}
                  </li>
                ))}
              </ul>
            </section>
          </div>

          {/* On a phone right after the price and the delivery, before the long texts; on a computer across the page, under them. */}
          {others.length > 0 && (
            <section aria-labelledby="related-heading" className="min-w-0 py-6 lg:order-last lg:col-span-2 lg:pb-0 lg:pt-20">
              <BandHeading id="related-heading" lead="Може да ти" title="хареса още" />
              <Carousel label="Подобни продукти">
                {others.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </Carousel>
            </section>
          )}

          <div className="space-y-2.5 lg:mt-5 lg:space-y-5">
            {description && (
              <section className="sheet" aria-labelledby="description-heading">
                <h2 id="description-heading" className="text-lg font-bold">
                  Описание
                </h2>
                <Description long={isLongText(description)}>
                  <p className="mt-2.5 whitespace-pre-line leading-relaxed text-ink/85">
                    {descriptionParts(description).map((part, i) => (part.bold ? <strong key={i}>{part.text}</strong> : part.text))}
                  </p>
                </Description>
              </section>
            )}

            <section className="sheet" aria-labelledby="specs-heading">
              <h2 id="specs-heading" className="text-lg font-bold">
                Характеристики
              </h2>
              <dl className="mt-3 text-[0.95rem]">
                {specs.map(([k, v]) => (
                  <div key={k} className="grid grid-cols-[2fr_3fr] gap-3 rounded-lg px-3 py-2.5 odd:bg-[#faf4f0]">
                    <dt className="text-ink-soft">{k}</dt>
                    <dd className="font-medium [overflow-wrap:anywhere]">{v}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
        </div>
      </div>

      <Suspense fallback={<div className="h-64 animate-pulse rounded-tile bg-sand" aria-hidden />}>
        <Reviews productId={product.id} slug={product.slug} />
      </Suspense>

      <div className="max-lg:pt-6">
        <RecentlyViewed current={cardData} />
      </div>

      <Explore not={[product.id, ...others.map((p) => p.id)]} />
    </div>
  );
}

function Skeleton() {
  return (
    <div className="space-y-6" aria-hidden>
      <div className="h-5 w-44 animate-pulse rounded-full bg-sand" />
      <div className="grid gap-6 lg:grid-cols-2 lg:gap-10">
        <div className="-mx-4 aspect-square animate-pulse bg-sand sm:-mx-6 lg:mx-0 lg:rounded-tile" />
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
    <div className="container-shop pt-2 lg:pt-8">
      <Suspense fallback={<Skeleton />}>
        <Content params={params} />
      </Suspense>
    </div>
  );
}
