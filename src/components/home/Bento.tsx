import Link from "next/link";
import { ProductVisual } from "@/components/product/PackShot";
import { SnowCap } from "@/components/season/SnowCap";
import { CategoryIcon } from "@/components/ui";
import { optimizedImage } from "@/lib/optimized-image";
import type { CategoryNode, ProductCardData } from "@/lib/queries";
import { isTileImage, TILE_PRESETS } from "@/lib/tile-art";

/** Whether a tile is a wide one: everywhere, or only until a computer's width ("phone"), where it is as wide as the rest. */
type Wide = boolean | "phone";

/** How wide a tile's picture is drawn: half the screen on a phone (more in a wide tile), a third on a computer. */
const artSizes = (wide: Wide) => (wide ? "(min-width: 768px) 384px, 62vw" : "(min-width: 768px) 384px, 48vw");
const frameSizes = "(min-width: 768px) 200px, 40vw";

const art = "tile-art absolute object-contain transition-transform duration-500 ease-out-soft group-hover:scale-[1.03]";
/** Where a tile's picture stands: across the bottom of a square tile, to the right of the name in a wide one. */
const artPlace = (wide: Wide) =>
  wide
    ? `bottom-0 right-[8%] h-[94%] w-[64%] object-right-bottom ${wide === "phone" ? "lg:inset-x-[1%] lg:h-[77%] lg:w-[98%] lg:object-bottom" : ""}`
    : "inset-x-[1%] bottom-0 h-[77%] w-[98%] object-bottom";

/** One of the ready-made illustrations. */
function CategoryArt({ src, wide }: { src: string; wide: Wide }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- sized by the tile's classes; the file itself is resized by optimizedImage
    <img {...optimizedImage(src, 384, artSizes(wide))} alt="" className={`${art} ${artPlace(wide)}`} loading="eager" decoding="async" />
  );
}

/** Uploads with a clear background are kept as PNG (or AVIF); everything else is a whole photo (see lib/images.ts). */
const isPhoto = (src: string) => !/\.(png|avif)$/i.test(src);

/** Where framed photos stand: along the bottom of a square tile, clear of a name on two lines, or to the right in a wide one (two on a phone, so the name has room). */
const framesPlace = (wide: Wide) =>
  `pointer-events-none absolute flex gap-2 sm:gap-3 ${
    wide
      ? `inset-y-[11%] right-[4%] w-[48%] sm:w-[60%] ${wide === "phone" ? "lg:inset-x-[7%] lg:bottom-[7%] lg:top-auto lg:h-[55%] lg:w-auto" : ""}`
      : "inset-x-[7%] bottom-[7%] h-[50%] sm:h-[55%]"
  }`;
const frame =
  "block min-w-0 flex-1 overflow-hidden rounded-2xl border-2 border-white bg-white shadow-[0_8px_16px_-8px_rgb(90_55_40/0.5)]";
const framed = "h-full w-full transition-transform duration-500 ease-out-soft group-hover:scale-[1.04]";

/** A picture the admin uploaded for the tile: a cut-out stands on the tile like the illustrations, a photo gets a frame. */
function UploadedArt({ src, wide }: { src: string; wide: Wide }) {
  if (isPhoto(src)) {
    return (
      <div className={framesPlace(wide)}>
        <span className={frame}>
          {/* eslint-disable-next-line @next/next/no-img-element -- sized by the tile's classes; the file itself is resized by optimizedImage */}
          <img {...optimizedImage(src, 384, artSizes(wide))} alt="" className={`${framed} object-cover`} loading="lazy" decoding="async" />
        </span>
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- sized by the tile's classes; the file itself is resized by optimizedImage
    <img {...optimizedImage(src, 384, artSizes(wide))} alt="" className={`${art} ${artPlace(wide)} drop-shadow-[0_12px_12px_rgb(90_55_40/0.25)]`} loading="lazy" decoding="async" />
  );
}

/** "Automatic": the category's own newest products in frames side by side; its icon while it has none. */
function TileArt({ products, icon, wide }: { products: ProductCardData[]; icon: string; wide: Wide }) {
  if (products.length === 0) {
    return (
      <span className={`absolute grid place-items-center text-gold ${wide ? `inset-y-0 right-[8%] w-[40%] ${wide === "phone" ? "lg:inset-x-0 lg:bottom-[10%] lg:top-auto lg:h-[46%] lg:w-auto" : ""}` : "inset-x-0 bottom-[10%] h-[46%]"}`} aria-hidden>
        <CategoryIcon name={icon} className="h-14 w-14 sm:h-20 sm:w-20" />
      </span>
    );
  }
  return (
    <div className={framesPlace(wide)} aria-hidden>
      {products.slice(0, wide ? 3 : 2).map((p, i) => (
        <span key={p.id} className={`${frame} ${i === 2 ? `max-sm:hidden ${wide === "phone" ? "lg:hidden" : ""}` : ""}`}>
          <ProductVisual product={p} sizes={frameSizes} className={framed} />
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
  wide?: Wide;
}) {
  const tile = category.tile;

  return (
    // The tile clips its picture, so the Christmas snow lies on this wrapper instead (see christmas.css):
    // it stands above the tile, and the sheen that crosses the tile stays inside it.
    // A grid of one cell: the tile fills it, whatever height the row gives.
    <div className={`snowy grid ${index < 6 ? "animate-settle" : "animate-rise"} ${wide ? `min-h-[min(32vw,12rem)] ${wide === "phone" ? "lg:min-h-[14rem]" : ""}` : "min-h-[min(44vw,14rem)]"} ${area}`} style={{ animationDelay: `${Math.min(80 + index * 60, 500)}ms` }}>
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

/**
 * How many columns each tile takes, so the last row is always full. The third one is wide everywhere; the
 * last one fills what is left of its row on a phone (two columns) and on a computer (four), where two left
 * over take half of it each. A number that divides by four fills whole rows on a computer without wide ones.
 */
function span(i: number, count: number): { wide: Wide; area: string } {
  if (count % 4 === 0) return i === 2 || i === count - 1 ? { wide: "phone", area: "col-span-2 lg:col-span-1" } : { wide: false, area: "" };
  if (i === 2) return { wide: true, area: "col-span-2" };
  const cells = count >= 3 ? count + 1 : count;
  const last = i === count - 1;
  if (last && cells % 2 === 1) return { wide: true, area: cells % 4 === 1 ? "col-span-2 lg:col-span-4" : "col-span-2" };
  if (i >= count - 2 && cells % 4 === 2) return { wide: false, area: "lg:col-span-2" };
  return { wide: false, area: "" };
}

export function Bento({ tree, showcase }: { tree: CategoryNode[]; showcase: Record<number, ProductCardData[]> }) {
  return (
    <section
      aria-label="Категории"
      className="bento grid grid-cols-2 gap-2.5 max-sm:-mx-1 sm:gap-4 lg:grid-cols-4"
    >
      {/* The page's title, for search engines and screen readers: the tiles speak for themselves. */}
      <h1 className="sr-only">Всичко за дома, за малки и големи</h1>
      {tree.map((c, i) => (
        <CategoryTile key={c.id} category={c} products={showcase[c.id] ?? []} index={i} {...span(i, tree.length)} />
      ))}
    </section>
  );
}
