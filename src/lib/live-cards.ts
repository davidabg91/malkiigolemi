import type { ProductCardData } from "./queries";

/** How many products /api/cards answers about at once (the limit of `idList`). */
const AT_ONCE = 60;

/**
 * Asks the shop about products the browser remembers. What comes back is on sale, priced as it is now; the
 * ones missing are gone. Throws when any part of the answer is missing, so nothing is forgotten by mistake.
 */
export async function askLiveCards(ids: number[], signal: AbortSignal): Promise<ProductCardData[]> {
  const parts = Array.from({ length: Math.ceil(ids.length / AT_ONCE) }, (_, i) => ids.slice(i * AT_ONCE, (i + 1) * AT_ONCE));
  const answers = await Promise.all(
    parts.map(async (part) => {
      const res = await fetch(`/api/cards?ids=${part.join(",")}`, { signal });
      if (!res.ok) throw new Error(`cards ${res.status}`);
      return (await res.json()) as ProductCardData[];
    }),
  );
  return answers.flat();
}
