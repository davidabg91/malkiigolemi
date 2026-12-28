import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { ViewCount } from "@/components/admin/ProductViews";
import { heavy } from "@/components/BandHeading";
import { LogoArt } from "@/components/ui";
import { discountPercent, formatPrice } from "@/lib/format";
import type { FreeDeliverySource } from "@/lib/free-delivery";
import { isSoldOut } from "@/lib/on-hand";
import { CARD_SIZES } from "@/lib/optimized-image";
import { priceRange } from "@/lib/product-colors";
import type { ProductCardData } from "@/lib/queries";
import { WishlistButton } from "./AddToCart";
import { CardDelivery } from "./CardDelivery";
import { CardFoot } from "./CardFoot";
import { SnowCap } from "@/components/season/SnowCap";
import { FreeDeliveryBanner } from "./FreeDelivery";
import { ProductVisual } from "./PackShot";
import { ratingLabel, Stars } from "./Stars";
import { productGrid } from "./product-grid";

/**
 * The lower price for several pieces, as a big chain's price label: from how many on red, the price of one on yellow.
 * Leaning like the headings. It fills the width it is given up to a limit, so the letters are as large as the numbers
 * let them be (`--letters`; see .deal-tag in globals.css). Draws nothing for a product without such a price.
 */
function DealTag({ product, className = "" }: { product: ProductCardData; className?: string }) {
  if (!product.bulkMinQty || !product.bulkPrice) return null;
  const qty = `от ${product.bulkMinQty} бр`;
  const price = formatPrice(product.bulkPrice);
  return (
    <span className={`deal-tag ${heavy.className} ${className}`} style={{ "--letters": qty.length + price.length * 1.4 } as CSSProperties}>
      <span className="deal-tag-qty">{qty}</span>
      <span className="deal-tag-price">
        {price}
        <small>/бр</small>
      </span>
    </span>
  );
}

export function Badges({ product }: { product: ProductCardData }) {
  const off = discountPercent(product.price, product.oldPrice);
  return (
    <div className="pointer-events-none flex flex-col items-start gap-1.5">
      {off > 0 && (
        <span className="rounded-full bg-tomato px-2.5 py-1 text-xs font-bold text-white">−{off}%</span>
      )}
      {product.isNew && (
        <span className="rounded-full bg-ink px-2.5 py-1 text-xs font-semibold text-cream">Ново</span>
      )}
      <DealTag product={product} />
    </div>
  );
}

/** The short badges on a card's photo: smaller, side by side, clear of the heart. The price for several is at its foot. */
function CardBadges({ product }: { product: ProductCardData }) {
  const off = discountPercent(product.price, product.oldPrice);
  const badge = "rounded-full px-2 py-[0.2rem] text-[0.68rem] font-semibold leading-tight whitespace-nowrap sm:px-2.5 sm:py-1 sm:text-xs";
  return (
    <div className="pointer-events-none absolute left-1.5 right-9 top-1.5 z-10 flex flex-wrap items-start gap-1 sm:left-2 sm:right-12 sm:top-2">
      {off > 0 && <span className={`${badge} bg-tomato text-white`}>−{off}%</span>}
      {product.isNew && <span className={`${badge} bg-ink/90 text-white`}>Ново</span>}
    </div>
  );
}

/**
 * The shop's badge in the bottom-right corner of a product photo, like a big chain's stamp. It sits on the
 * photo frame rather than in the file, so every photo gets it, uploads included. Large photos only: the cards in a
 * list are kept clean, as in the owner's picture.
 */
export function ProductStamp({ className = "" }: { className?: string }) {
  return (
    <span aria-hidden className={`pointer-events-none absolute z-[1] rounded-full bg-white/95 shadow-[0_2px_8px_rgb(15_23_42/0.12)] ring-1 ring-black/5 ${className}`}>
      <LogoArt className="h-full w-auto" />
    </span>
  );
}

/**
 * The bottom edge of a product photo: the "Безплатна доставка" banner for a product that ships free, and
 * above it what sits in the photo's corners (`children`: the shop's stamp, the admin's view count). With no
 * banner the corners are where they always were. It lies over the photo, outside the photo's own link, so a
 * screen reader reads the banner. `className` rounds its lower corners like the photo's.
 */
export function PhotoFoot({ product, large = false, className = "", children }: { product: FreeDeliverySource; large?: boolean; className?: string; children?: ReactNode }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[1]">
      {/* No height of its own: the corners hang from the banner's top edge, or from the photo's bottom. */}
      <div className="relative">{children}</div>
      <FreeDeliveryBanner product={product} large={large} className={className} />
    </div>
  );
}

/**
 * A product in a list, as in the owner's picture (December 2026): a white card with the photo inside it, the name on
 * two lines, and one row with the delivery time and the red price that adds to the cart.
 */
export function ProductCard({ product }: { product: ProductCardData }) {
  const href = `/produkt/${product.slug}`;
  const isFull = Boolean(product.image && /\.(jpe?g|webp)$/i.test(product.image));
  // The size or weight, when it says something: "1 бр" is every product.
  const unit = /^1\s*бр\.?$/i.test(product.unit.trim()) ? "" : product.unit;
  const range = priceRange(product);
  const out = isSoldOut(product);
  const oldPrice = range.min === product.price && range.min === range.max && product.oldPrice && product.oldPrice > product.price ? product.oldPrice : null;
  return (
    <article className="product-card group relative flex h-full min-w-0 flex-col rounded-card bg-paper p-[0.45rem] shadow-soft transition duration-300 hover:-translate-y-1 hover:shadow-lift sm:p-2.5">
      <SnowCap />
      <div className="relative">
        <Link
          href={href}
          tabIndex={-1}
          aria-hidden
          className="relative block aspect-[4/3] overflow-hidden rounded-[0.85rem]"
          style={{ background: isFull ? "#efefed" : `color-mix(in srgb, ${product.color} 4%, #efefed)` }}
        >
          <ProductVisual
            product={product}
            sizes={CARD_SIZES}
            // What ran out is paler, so it is told apart at a glance.
            className={`absolute inset-0 m-auto ${out ? "opacity-50 grayscale-[35%]" : ""} ${
              isFull
                ? "h-full w-full transition-transform duration-500 ease-out-soft group-hover:scale-105"
                : "h-[92%] w-[92%] transition-transform duration-500 ease-out-soft group-hover:-rotate-3 group-hover:scale-[1.07]"
            }`}
          />
        </Link>
        <PhotoFoot product={product} className="rounded-b-[0.85rem]">
          <div className="deal-place">
            {/* Admins only: how many times the product was opened. */}
            <ViewCount id={product.id} className="mb-1.5 ml-1.5" />
            <DealTag product={product} className="mb-1.5 ml-1" />
          </div>
        </PhotoFoot>
        <CardBadges product={product} />
        <WishlistButton product={product} className="card-heart absolute right-1 top-1 z-10 sm:right-2 sm:top-2" />
      </div>

      <div className="flex flex-1 flex-col pt-2">
        <h3 className="line-clamp-2 min-h-[2.4em] px-1 text-[0.95rem] font-semibold leading-[1.2] sm:text-base sm:leading-[1.2]">
          <Link href={href} className="after:absolute after:inset-0 after:rounded-card hover:text-forest">
            {product.name}
          </Link>
        </h3>
        {/* One line of the same height on every card, so the rows below stand level. */}
        <div className="mt-auto flex h-5 items-center justify-between gap-2 px-1 text-xs text-ink-soft">
          <div className="flex min-w-0 items-center gap-1.5">
            {product.reviewCount ? (
              <span className="flex shrink-0 items-center gap-1">
                <Stars value={product.rating ?? 0} className="h-3 w-3" />
                <span className="tabular-nums">({product.reviewCount})</span>
                <span className="sr-only">Оценка {ratingLabel(product.rating ?? 0)}</span>
              </span>
            ) : null}
            {unit && <span className="truncate">{unit}</span>}
          </div>
          {oldPrice && (
            <span className="shrink-0 pr-[14%] tabular-nums line-through">
              <span className="sr-only">Стара цена </span>
              {formatPrice(oldPrice)}
            </span>
          )}
        </div>
        <CardFoot product={product} delivery={<CardDelivery product={product} />} />
      </div>
    </article>
  );
}

export function ProductGrid({ products }: { products: ProductCardData[] }) {
  return (
    <ul className={productGrid}>
      {products.map((p) => (
        <li key={p.id}>
          <ProductCard product={p} />
        </li>
      ))}
    </ul>
  );
}
