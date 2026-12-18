import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { ProductVisual } from "@/components/product/PackShot";
import { SnowCap } from "@/components/season/SnowCap";
import { btn, CategoryIcon } from "@/components/ui";
import { optimizedImage } from "@/lib/optimized-image";
import type { CategoryNode, ProductCardData } from "@/lib/queries";
import { isTileImage, TILE_PRESETS } from "@/lib/tile-art";

const art = "tile-art absolute object-contain transition-transform duration-500 ease-out-soft group-hover:scale-[1.03]";
/** Where a tile's picture stands: across the bottom of a square tile, to the right of the name in a wide one. */
const artPlace = (wide: boolean) =>
  wide ? "bottom-0 right-[8%] h-[94%] w-[64%] object-right-bottom" : "inset-x-[1%] bottom-0 h-[77%] w-[98%] object-bottom";

/** One of the ready-made illustrations. */
function CategoryArt({ src, wide }: { src: string; wide: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- sized by the tile's classes; the file itself is resized by optimizedImage
    <img {...optimizedImage(src, 640)} alt="" className={`${art} ${artPlace(wide)}`} loading="eager" decoding="async" />
  );
}

/** Uploads with a clear background are kept as PNG (or AVIF); everything else is a whole photo (see lib/images.ts). */
const isPhoto = (src: string) => !/\.(png|avif)$/i.test(src);

/** Where framed photos stand: along the bottom of a square tile, clear of a name on two lines, or to the right in a wide one. */
const framesPlace = (wide: boolean) =>
  `pointer-events-none absolute flex gap-2 sm:gap-3 ${wide ? "inset-y-[11%] right-[4%] w-[60%]" : "inset-x-[7%] bottom-[7%] h-[50%] sm:h-[55%]"}`;
const frame =
  "block min-w-0 flex-1 overflow-hidden rounded-2xl border-2 border-white bg-white shadow-[0_8px_16px_-8px_rgb(90_55_40/0.5)]";
const framed = "h-full w-full transition-transform duration-500 ease-out-soft group-hover:scale-[1.04]";

/** A picture the admin uploaded for the tile: a cut-out stands on the tile like the illustrations, a photo gets a frame. */
function UploadedArt({ src, wide }: { src: string; wide: boolean }) {
  if (isPhoto(src)) {
    return (
      <div className={framesPlace(wide)}>
        <span className={frame}>
          {/* eslint-disable-next-line @next/next/no-img-element -- sized by the tile's classes; the file itself is resized by optimizedImage */}
          <img {...optimizedImage(src, 640)} alt="" className={`${framed} object-cover`} loading="lazy" decoding="async" />
        </span>
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- sized by the tile's classes; the file itself is resized by optimizedImage
    <img {...optimizedImage(src, 640)} alt="" className={`${art} ${artPlace(wide)} drop-shadow-[0_12px_12px_rgb(90_55_40/0.25)]`} loading="lazy" decoding="async" />
  );
}

/** "Automatic": the category's own newest products in frames side by side; its icon while it has none. */
function TileArt({ products, icon, wide }: { products: ProductCardData[]; icon: string; wide: boolean }) {
  if (products.length === 0) {
    return (
      <span className={`absolute grid place-items-center text-gold ${wide ? "inset-y-0 right-[8%] w-[40%]" : "inset-x-0 bottom-[10%] h-[46%]"}`} aria-hidden>
        <CategoryIcon name={icon} className="h-14 w-14 sm:h-20 sm:w-20" />
      </span>
    );
  }
  return (
    <div className={framesPlace(wide)} aria-hidden>
      {products.slice(0, wide ? 3 : 2).map((p) => (
        <span key={p.id} className={frame}>
          <ProductVisual product={p} className={framed} />
        </span>
      ))}
    </div>
  );
}

function CategoryTile({
  category,
  products,
  area,
  index,
  wide = false,
}: {
  category: CategoryNode;
  products: ProductCardData[];
  area: string;
  index: number;
  /** The tile takes the whole width of a phone (and two columns of a computer). */
  wide?: boolean;
}) {
  const tile = category.tile;

  return (
    // The tile clips its picture, so the Christmas snow lies on this wrapper instead (see christmas.css):
    // it stands above the tile, and the sheen that crosses the tile stays inside it.
    // A grid of one cell: the tile fills it, whatever height the row gives.
    <div className={`snowy grid animate-rise ${wide ? "min-h-[min(32vw,12rem)]" : "min-h-[min(44vw,14rem)]"} ${area}`} style={{ animationDelay: `${80 + index * 60}ms` }}>
    <Link
      href={`/kategoria/${category.slug}`}
      className="bento-tile group relative isolate overflow-hidden rounded-tile px-[1.05rem] pt-3.5 text-ink transition-shadow duration-300 hover:shadow-lift sm:px-6 sm:pt-5"
    >
      {isTileImage(tile) ? <UploadedArt src={tile} wide={wide} /> : tile && TILE_PRESETS[tile] ? <CategoryArt src={TILE_PRESETS[tile]} wide={wide} /> : <TileArt products={products} icon={category.icon} wide={wide} />}
      <span className="plant" aria-hidden />
      <div className="relative z-10">
        <h2 className="max-w-[12ch] font-display text-[min(5.1vw,1.5rem)] leading-[1.08] sm:text-2xl">{category.name}</h2>
        <span className="gold-stroke mt-1.5" aria-hidden />
      </div>
    </Link>
    <SnowCap />
    </div>
  );
}

// Grid areas for up to seven categories; anything beyond flows into extra rows.
const AREAS = [
  "lg:[grid-area:c1]",
  "lg:[grid-area:c2]",
  "col-span-2 lg:[grid-area:c3]",
  "lg:[grid-area:c4]",
  "lg:[grid-area:c5]",
  "lg:[grid-area:c6]",
  "lg:[grid-area:c7]",
];

export function Bento({
  tree,
  showcase,
  total,
}: {
  tree: CategoryNode[];
  showcase: Record<number, ProductCardData[]>;
  total: number;
}) {
  // Past the seventh they go two in a row on a phone; one left over at the end takes the whole row.
  const rest = tree.length - 7;
  const alone = (i: number) => i === rest - 1 && rest % 2 === 1;

  return (
    <section
      aria-label="Категории"
      className="bento grid grid-cols-2 gap-2.5 max-sm:-mx-1 sm:gap-4 lg:grid-cols-4"
    >
      {/* The wrapper carries the Christmas snow; the panel itself clips its background. */}
      <div className="snowy snowy-wide col-span-2 hidden animate-rise lg:grid lg:[grid-area:intro]">
        <div className="bento-tile bento-intro relative isolate flex flex-col overflow-hidden rounded-tile p-8 text-ink xl:p-10">
          <span className="plant" aria-hidden />
          {/* At Christmas: the branch and the present from under the categories on a phone (see christmas.css). */}
          <span className="intro-art" aria-hidden>
            {/* eslint-disable-next-line @next/next/no-img-element -- decoration of a fixed size */}
            <img src="/xmas-present.webp" alt="" loading="lazy" className="absolute bottom-0 right-0 w-[27%]" />
          </span>
          <p className="glass-pill relative w-fit text-xs font-bold uppercase tracking-[0.14em]">Официален магазин на общността</p>
          <h1 className="relative mt-auto max-w-[14ch] pt-6 font-display text-[2.4rem] leading-[1.05] tracking-tight xl:text-[3.2rem]">
            Всичко за дома, <span className="text-tomato">за малки и големи</span>
          </h1>
          <span className="gold-stroke relative mt-4 !w-40 shrink-0" aria-hidden />
          <p className="relative mt-4 max-w-[27rem] text-ink-soft xl:text-lg">
            {total > 0 ? `${total} подбрани продукта` : "Подбрани качествени стоки"} — любими предложения от доверената Facebook общност с бърза доставка за 24 часа.
          </p>
          <div className="relative mt-6 flex flex-wrap gap-3">
            <Link href="/promo" className={btn.primary}>
              Виж промоциите
              <ArrowRight className="h-[18px] w-[18px]" />
            </Link>
            <Link href="/produkti" className={btn.ghost}>
              Всички продукти
            </Link>
          </div>
        </div>
        <SnowCap />
      </div>

      {tree.slice(0, 7).map((c, i) => (
        <CategoryTile key={c.id} category={c} products={showcase[c.id] ?? []} area={AREAS[i]} index={i} wide={i === 2} />
      ))}
      {tree.slice(7).map((c, i) => (
        <CategoryTile key={c.id} category={c} products={showcase[c.id] ?? []} area={alone(i) ? "col-span-2 lg:col-span-4" : ""} index={7 + i} wide={alone(i)} />
      ))}
    </section>
  );
}
