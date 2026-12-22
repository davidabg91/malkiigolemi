/**
 * One-time tidying of the catalogue's categories (22 December 2026). The shop had 22 main categories, many with one
 * or two products and several about the same thing („Играчки ролеви“, „Играчки спортни“, „Дървени играчки“…).
 * They become 8, and what they were about lives on as subcategories.
 * Runs once. How everything stood before is kept in `settings` under the same key, and every old address leads to
 * the new place. Whatever the admin arranges afterwards is never touched again.
 */
import { eq, inArray, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "./schema";
import { categories, categoryRedirects, products, promotionProducts, promotions, settings } from "./schema";

const KEY = "categories-merged-2026-12";

type Shelf = {
  slug: string;
  name: string;
  /** By article number: the products that belong here, wherever they stood. */
  skus?: string[];
  /** Categories that end: whatever else is in them comes here, and so do their addresses. */
  takes?: string[];
};
type Main = Shelf & { icon?: string; tone?: string; before?: string; shelves: Shelf[] };

const TREE: Main[] = [
  {
    slug: "kozmetika",
    name: "Козметика и парфюми",
    shelves: [
      { slug: "parfyumi", name: "Парфюми" },
      { slug: "za-litse", name: "За лице" },
      { slug: "za-tyalo", name: "За тяло", takes: ["zdrave"] },
    ],
  },
  {
    slug: "igrachki",
    name: "Играчки",
    shelves: [
      { slug: "igrachki-za-nai-malkite", name: "За най-малките" },
      { slug: "obrazovatelni-igri", name: "Образователни и настолни игри", skus: ["12121223"], takes: ["igrachki-sportni"] },
      { slug: "risuvatelni", name: "Рисуване и моделин", skus: ["12121225"] },
      { slug: "kolichki-i-figurki", name: "Колички и фигурки", skus: ["12121414"], takes: ["igrachki-muzikalni"] },
      { slug: "igrachki-rolevi", name: "Ролеви игри и кукли", takes: ["kukli-i-aksesoari"] },
      { slug: "darveni-igrachki", name: "Дървени играчки", skus: ["12121248", "12121289", "12121450"] },
      { slug: "konstruktori-i-lego", name: "Конструктори и LEGO" },
    ],
  },
  {
    slug: "pochistvane-i-prane",
    name: "Пране и почистване",
    shelves: [
      { slug: "perilni-preparati", name: "За пране", skus: ["12121222", "12121318"] },
      { slug: "omekotiteli", name: "Омекотители", skus: ["12121236", "12121281"] },
      { slug: "pochistvashti-preparati", name: "За почистване", skus: ["12121257", "12121285", "12121294"] },
    ],
  },
  { slug: "bebe-i-dete", name: "Бебе и дете", skus: ["12121264", "12121343"], shelves: [{ slug: "mokri-karpi", name: "Мокри кърпи" }] },
  {
    slug: "kuhnya",
    name: "Кухня",
    icon: "CookingPot",
    tone: "peach",
    before: "dom-i-ofis",
    shelves: [
      {
        slug: "chashi",
        name: "Чаши и кани",
        skus: ["12121230", "12121242", "12121270", "12121271", "12121272", "12121290", "12121291", "12121346", "12121350", "12121357", "12121359"],
        takes: ["sedmichni-predlozheniya"],
      },
      { slug: "tigani", name: "Тигани, тенджери и тави", skus: ["12121258", "12121295", "12121344", "12121351", "12121358", "12121382", "12121387"] },
      { slug: "nozhove", name: "Ножове и прибори", skus: ["12121235", "12121243", "12121298"] },
      { slug: "kupi-i-servirane", name: "Купи и сервиране", skus: ["12121261", "12121268", "12121356", "12121383"] },
      { slug: "kutii-i-burkancheta", name: "Кутии за храна и бурканчета", skus: ["12121266", "12121293", "12121296", "12121319", "12121410"] },
    ],
  },
  {
    slug: "dom-i-ofis",
    name: "Дом и офис",
    shelves: [
      {
        slug: "sahranenie",
        name: "Съхранение",
        skus: ["12121253", "12121288", "12121292", "12121299", "12121301", "12121311", "12121325", "12121368"],
      },
      { slug: "tehnika", name: "Техника и уреди", skus: ["12121256", "12121284", "12121355", "12121367", "12121412", "12121418"] },
      { slug: "chanti", name: "Чанти и куфари", skus: ["12121287"] },
      { slug: "suveniri", name: "Подаръци и сувенири" },
      { slug: "domashni-potrebi", name: "Домашни потреби", skus: ["12121347"] },
    ],
  },
];

/** How many main categories the shop had before; 0 when there was nothing to do. */
export async function mergeCategories(db: LibSQLDatabase<typeof schema>) {
  const [done] = await db.select().from(settings).where(eq(settings.key, KEY)).limit(1);
  if (done) return 0;

  const [cats, stands, promos, promoProducts, redirects] = await Promise.all([
    db.select().from(categories),
    db.select({ id: products.id, sku: products.sku, categoryId: products.categoryId }).from(products),
    db.select().from(promotions),
    db.select().from(promotionProducts),
    db.select().from(categoryRedirects),
  ]);
  const bySlug = new Map(cats.map((c) => [c.slug, c]));
  // Only the catalogue this was written for: a sample or an empty database has none of these.
  if (!["sahranenie", "igrachki-rolevi", "darveni-igrachki", "chashi", "dom-i-ofis"].every((s) => bySlug.has(s))) return 0;

  const idOf = (slug: string) => sql<number>`(select id from categories where slug = ${slug})`;
  const steps: BatchItem<"sqlite">[] = [
    db.insert(settings).values({ key: KEY, value: JSON.stringify({ categories: cats, products: stands.map((p) => [p.id, p.categoryId]), promotions: promos, redirects }) }),
  ];

  // A discount on a whole category stays on the very products it covers today, whatever moves in or out of it.
  for (const promo of promos.filter((p) => p.categoryId !== null)) {
    const inside = new Set(cats.filter((c) => c.id === promo.categoryId || c.parentId === promo.categoryId).map((c) => c.id));
    const listed = new Set(promoProducts.filter((r) => r.promotionId === promo.id).map((r) => r.productId));
    const covered = stands.filter((p) => inside.has(p.categoryId) && !listed.has(p.id));
    if (covered.length > 0) steps.push(db.insert(promotionProducts).values(covered.map((p) => ({ promotionId: promo.id, productId: p.id }))));
    steps.push(db.update(promotions).set({ categoryId: null }).where(eq(promotions.id, promo.id)));
  }

  for (const main of TREE) {
    const look = { icon: main.icon ?? bySlug.get(main.slug)?.icon, tone: main.tone ?? bySlug.get(main.slug)?.tone };
    if (!bySlug.has(main.slug)) steps.push(db.insert(categories).values({ slug: main.slug, name: main.name, ...look, tile: "auto" }));
    steps.push(db.update(categories).set({ name: main.name, parentId: null, active: true }).where(eq(categories.slug, main.slug)));
    main.shelves.forEach((shelf, sort) => {
      const place = { name: shelf.name, parentId: idOf(main.slug), sort };
      if (bySlug.has(shelf.slug)) {
        const { id } = bySlug.get(shelf.slug)!;
        // What was under a category that is now itself under another one.
        steps.push(db.update(categories).set({ parentId: idOf(main.slug) }).where(eq(categories.parentId, id)));
        steps.push(db.update(categories).set({ ...place, active: true }).where(eq(categories.id, id)));
      } else steps.push(db.insert(categories).values({ slug: shelf.slug, ...look, ...place }));
    });
    for (const shelf of [main, ...main.shelves]) {
      if (shelf.skus?.length) steps.push(db.update(products).set({ categoryId: idOf(shelf.slug) }).where(inArray(products.sku, shelf.skus)));
      // An address in use by a category is no longer an old address of another one.
      steps.push(db.delete(categoryRedirects).where(eq(categoryRedirects.slug, shelf.slug)));
    }
  }

  // Last, once every product has its place: the categories that end.
  for (const main of TREE) {
    for (const shelf of [main, ...main.shelves]) {
      for (const slug of shelf.takes ?? []) {
        const old = bySlug.get(slug);
        if (!old) continue;
        steps.push(
          db.update(products).set({ categoryId: idOf(shelf.slug) }).where(eq(products.categoryId, old.id)),
          db.update(categories).set({ parentId: idOf(main.slug) }).where(eq(categories.parentId, old.id)),
          db.update(categoryRedirects).set({ categoryId: idOf(shelf.slug) }).where(eq(categoryRedirects.categoryId, old.id)),
          db.insert(categoryRedirects).values({ slug, categoryId: idOf(shelf.slug) }).onConflictDoUpdate({ target: categoryRedirects.slug, set: { categoryId: idOf(shelf.slug) } }),
          db.delete(categories).where(eq(categories.id, old.id)),
        );
      }
    }
  }

  // The main categories keep the order the admin gave them; a new one goes right before the one it came out of.
  const moved = new Set(TREE.flatMap((m) => m.shelves.map((s) => s.slug)));
  const gone = new Set(TREE.flatMap((m) => [m, ...m.shelves].flatMap((s) => s.takes ?? [])));
  const roots = cats.filter((c) => c.parentId === null).sort((a, b) => a.sort - b.sort || a.id - b.id);
  const order = roots.map((c) => c.slug).filter((s) => !moved.has(s) && !gone.has(s));
  for (const main of TREE) if (main.before && !order.includes(main.slug)) order.splice(order.indexOf(main.before), 0, main.slug);
  order.forEach((slug, sort) => steps.push(db.update(categories).set({ sort }).where(eq(categories.slug, slug))));

  await db.batch(steps as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  return roots.length;
}
