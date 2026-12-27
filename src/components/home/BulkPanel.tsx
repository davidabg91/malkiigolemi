import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { heavy } from "@/components/BandHeading";
import { ProductVisual } from "@/components/product/PackShot";
import { discountPercent, formatPrice } from "@/lib/format";
import type { ProductCardData } from "@/lib/queries";

/** One product with its price for several pieces: how much is off, from how many, and what the smallest such order saves. */
function BulkCard({ product, qty, price }: { product: ProductCardData; qty: number; price: number }) {
  const off = discountPercent(price, product.price);
  const isFull = Boolean(product.image && /\.(jpe?g|webp)$/i.test(product.image));
  return (
    <Link href={`/produkt/${product.slug}`} className="bulk-card group">
      <span className="relative block aspect-square overflow-hidden rounded-[0.85rem]" style={{ background: isFull ? "#efefed" : `color-mix(in srgb, ${product.color} 4%, #efefed)` }}>
        <ProductVisual
          product={product}
          size={256}
          sizes="(min-width: 1024px) 190px, (min-width: 640px) 25vw, 45vw"
          className={`absolute inset-0 m-auto transition-transform duration-500 ease-out-soft group-hover:scale-105 ${isFull ? "h-full w-full" : "h-[88%] w-[88%]"}`}
        />
      </span>
      {off > 0 && <span className={`bulk-off ${heavy.className}`}>−{off}%</span>}
      <span className={`bulk-qty ${heavy.className}`}>от {qty} бр</span>
      <span className="line-clamp-2 min-h-[2.4em] px-1 text-sm font-semibold leading-[1.2] sm:text-[0.95rem] sm:leading-[1.2]">{product.name}</span>
      <span className="mt-auto flex flex-wrap items-baseline gap-x-1.5 px-1 pt-2 tabular-nums">
        <span className="whitespace-nowrap text-lg font-bold leading-tight text-tomato sm:text-xl sm:leading-tight xl:text-[1.35rem]">{formatPrice(price)}</span>
        {product.price > price && (
          <span className="whitespace-nowrap text-xs text-ink-soft sm:text-sm">
            <span className="sr-only">вместо </span>
            <s>{formatPrice(product.price)}</s>
          </span>
        )}
      </span>
      {product.price > price && (
        <span className="px-1 pb-1 text-xs leading-snug text-ink-soft">
          Спестяваш <strong className="whitespace-nowrap font-semibold text-ink tabular-nums">{formatPrice((product.price - price) * qty)}</strong>
        </span>
      )}
    </Link>
  );
}

/** „Зареди за месеца“: products that cost less when several are bought, on a panel in the two colours of the logo. */
export function BulkPanel({ products }: { products: ProductCardData[] }) {
  return (
    <section className="bulk-panel" aria-labelledby="bulk-heading">
      <div className="bulk-words">
        <div className={`band-heading ${heavy.className}`}>
          <p className="band-eyebrow">Зареди за месеца</p>
          <h2 id="bulk-heading">
            <span className="band-lead">Купи повече, </span>
            <span className="band">плати по-малко</span>
          </h2>
        </div>
        <p className="mt-4 max-w-sm text-[0.95rem] leading-snug text-white sm:text-base sm:leading-snug">Вземи няколко броя и по-ниската цена се смята сама в количката.</p>
      </div>
      <ul className="bulk-list" style={{ "--n": products.length } as CSSProperties}>
        {products.map(
          (p) =>
            p.bulkPrice !== null &&
            p.bulkMinQty !== null && (
              <li key={p.id} className="min-w-0">
                <BulkCard product={p} qty={p.bulkMinQty} price={p.bulkPrice} />
              </li>
            ),
        )}
      </ul>
      <Link href="/promo" className="bulk-all">
        Виж всички оферти
        <ArrowRight className="h-[18px] w-[18px]" aria-hidden />
      </Link>
    </section>
  );
}
