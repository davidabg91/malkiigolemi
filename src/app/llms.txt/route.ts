import { connection } from "next/server";
import { absoluteUrl, getSeoCatalog, lowestPrice, productTitle } from "@/lib/seo";
import { isSoldOut } from "@/lib/on-hand";
import { site, STORE } from "@/lib/site";

// A plain-text map of the shop for AI assistants (ChatGPT, Perplexity, Gemini), see llmstxt.org.
export async function GET() {
  // Made when asked for: a file kept from the build would go on listing hidden products.
  await connection();
  const catalog = await getSeoCatalog();
  const byCategory = new Map<string, string[]>();
  for (const p of catalog) {
    const key = [p.parentCategory, p.category].filter(Boolean).join(" › ");
    const { price, from } = lowestPrice(p);
    const line = `- [${productTitle(p)}](${absoluteUrl(`/produkt/${p.slug}`)}): ${from ? "от " : ""}${(price / 100).toFixed(2)} €${isSoldOut(p) ? " (изчерпано)" : ""}`;
    byCategory.set(key, [...(byCategory.get(key) ?? []), line]);
  }
  const body = [
    `# ${site.name}`,
    "",
    `> ${site.description}`,
    "",
    `Онлайн магазин в България (${site.domain}). Крайни цени в евро. Доставка с Еконт, Спиди и BOX NOW до офис, адрес или автомат; преглед преди плащане; 14 дни право на връщане.`,
    "",
    `Физически магазин: ${STORE.address}. Работно време: ${site.workHours}. Поръчка от сайта може да се вземе и оттам без такса.`,
    "",
    "## Информация",
    `- [Доставка и плащане](${absoluteUrl("/dostavka")})`,
    `- [Контакти и магазин в Плевен](${absoluteUrl("/kontakti")}): ${site.phone}, ${site.email}`,
    `- [Общи условия](${absoluteUrl("/usloviya")})`,
    `- [Всички продукти](${absoluteUrl("/produkti")})`,
    "",
    ...[...byCategory].flatMap(([name, lines]) => [`## ${name}`, ...lines, ""]),
  ].join("\n");
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=0, s-maxage=3600" } });
}
