import { choiceTitle } from "@/lib/product-colors";
import { flavourPictures } from "@/lib/flavours";
import { variantPaints } from "@/lib/variant-paint";

/**
 * What stands next to a choice: a flavour's dish on a small gold-rimmed plate (two for "Телешко със сьомга"),
 * otherwise the dot of a colour or model. `className` is the dot's size, `plate` the plate's.
 */
export function ChoiceMark({ name, of, className, plate = "h-7 w-7" }: { name: string; of?: readonly string[] | null; className?: string; plate?: string }) {
  const pictures = flavourPictures(name);
  if (!pictures.length) return <ColorDot name={name} of={of} className={className} />;
  return (
    <span aria-hidden className="inline-flex shrink-0 items-center">
      {pictures.map((src, i) => (
        <span
          key={src}
          className={`grid place-items-center rounded-full bg-[radial-gradient(circle,#fff_55%,#f6efe6_60%,#fff_72%)] shadow-[0_1px_3px_rgb(46_35_32/0.22)] ring-1 ring-[#c9a45c] ${plate} ${i ? "-ml-1.5" : ""}`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- a few KB, already the right size */}
          <img src={src} alt="" width={128} height={128} loading="lazy" decoding="async" className="h-[74%] w-[74%] object-contain" />
        </span>
      ))}
    </span>
  );
}

/**
 * The dot of a colour, flavour or model; a size gets none. `of` is the product's whole list, which keeps the dots
 * of one product different from each other.
 */
export function ColorDot({ name, of, className = "h-3.5 w-3.5" }: { name: string; of?: readonly string[] | null; className?: string }) {
  const paint = variantPaints(of?.includes(name) ? of : [name]).get(name);
  if (!paint) return null;
  return (
    <span
      aria-hidden
      className={`inline-block shrink-0 rounded-full border border-ink/20 ${className}`}
      style={{ background: paint }}
    />
  );
}

/**
 * "● Цвят: Червен" or "● Вариант: Голяма" — what was chosen, next to a product in the cart or in an order.
 * `of` is the product's whole list when it is at hand, so the word is the same as on the product's page.
 */
export function ColorTag({ name, of, className = "" }: { name: string; of?: readonly string[] | null; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium text-ink ${className}`}>
      <ChoiceMark name={name} of={of} />
      <span>
        <span className="text-ink-soft">{choiceTitle(of?.length ? of : [name])}:</span> {name}
      </span>
    </span>
  );
}
