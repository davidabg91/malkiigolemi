import { choiceTitle } from "@/lib/product-colors";
import { variantPaints } from "@/lib/variant-paint";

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
      <ColorDot name={name} of={of} />
      <span>
        <span className="text-ink-soft">{choiceTitle(of?.length ? of : [name])}:</span> {name}
      </span>
    </span>
  );
}
