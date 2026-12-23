import { and, asc, desc, eq, inArray, like, sql, type SQL } from "drizzle-orm";
import { ExternalLink, Eye, Pencil, Plus, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdminSkeleton, PageTitle, Panel, td, th } from "@/components/admin/bits";
import { BULK_PRODUCTS_FORM, BulkProductsBar, SelectAllProducts } from "@/components/admin/BulkProducts";
import { DeleteButton, ToggleActive } from "@/components/admin/RowActions";
import { StockButton } from "@/components/admin/StockButton";
import { ProductVisual } from "@/components/product/PackShot";
import { DeliveryPill } from "@/components/product/DeliveryPill";
import { btn, FacebookIcon } from "@/components/ui";
import { db } from "@/db";
import { brands, categories, products, type Product } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { availabilityOf } from "@/lib/availability";
import { formatPrice } from "@/lib/format";

export const metadata: Metadata = { title: "Продукти" };

const PER_PAGE = 30;

/** Sold out on the site: the product, or at least one of its colours (lib/on-hand.ts). */
const anySoldOut = sql`(case when json_array_length(${products.colorOptions}) = 0 then ${products.onHand} = 0 else exists (select 1 from json_each(${products.colorOnHand}) where value = 0) end)`;

/** Only what the button needs goes to the browser. */
const stockOf = ({ id, name, onHand, colorOnHand, colorOptions }: Product) => ({ id, name, onHand, colorOnHand, colorOptions });

async function AdminProducts({ searchParams }: Pick<PageProps<"/admin/produkti">, "searchParams">) {
  await requireAdmin();
  const sp = await searchParams;
  const q = (typeof sp.q === "string" ? sp.q : "").trim().slice(0, 60);
  const cat = Number(sp.cat) || 0;
  const page = Math.max(1, Number(sp.page) || 1);
  const onlyOut = sp.izcherpani === "1";

  const allCategories = await db.select().from(categories).orderBy(asc(categories.sort), asc(categories.id));
  const roots = allCategories.filter((c) => c.parentId === null);

  const where: SQL[] = [];
  for (const word of q.toLowerCase().split(/\s+/).filter(Boolean)) {
    where.push(like(products.searchText, `%${word.replace(/[%_]/g, "")}%`));
  }
  if (cat) {
    const ids = [cat, ...allCategories.filter((c) => c.parentId === cat).map((c) => c.id)];
    where.push(inArray(products.categoryId, ids));
  }

  const soldOut = await db.$count(products, and(...where, anySoldOut));
  if (onlyOut) where.push(anySoldOut);

  const [rows, [{ total }]] = await Promise.all([
    db
      .select({ product: products, brand: brands.name, category: categories.name })
      .from(products)
      .leftJoin(brands, eq(products.brandId, brands.id))
      .leftJoin(categories, eq(products.categoryId, categories.id))
      .where(and(...where))
      .orderBy(desc(products.id))
      .limit(PER_PAGE)
      .offset((page - 1) * PER_PAGE),
    db.select({ total: sql<number>`count(*)` }).from(products).where(and(...where)),
  ]);
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));

  const hrefFor = (p: number, out = onlyOut) => {
    const qs = new URLSearchParams();
    if (q) qs.set("q", q);
    if (cat) qs.set("cat", String(cat));
    if (out) qs.set("izcherpani", "1");
    if (p > 1) qs.set("page", String(p));
    const s = qs.toString();
    return s ? `/admin/produkti?${s}` : "/admin/produkti";
  };

  return (
    <>
      <PageTitle
        title="Продукти"
        sub={`${total} ${total === 1 ? "продукт" : "продукта"}`}
        action={
          <Link href="/admin/produkti/nov" className={btn.primary}>
            <Plus className="h-[18px] w-[18px]" />
            Нов продукт
          </Link>
        }
      />

      <form className="mb-5 flex flex-wrap gap-2" role="search">
        <div className="relative min-w-56 flex-1">
          <label htmlFor="q" className="sr-only">
            Търсене по име, марка или номер
          </label>
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" aria-hidden />
          <input id="q" name="q" defaultValue={q} placeholder="Име, марка или артикулен №" className="field pl-11" />
        </div>
        <label htmlFor="cat" className="sr-only">
          Категория
        </label>
        <select id="cat" name="cat" defaultValue={cat || ""} className="field w-auto">
          <option value="">Всички категории</option>
          {roots.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        {onlyOut && <input type="hidden" name="izcherpani" value="1" />}
        <button type="submit" className={btn.dark}>
          Филтрирай
        </button>
        {(soldOut > 0 || onlyOut) && (
          <Link
            href={hrefFor(1, !onlyOut)}
            aria-current={onlyOut ? "true" : undefined}
            className={`inline-flex h-12 items-center rounded-full px-5 font-semibold transition ${onlyOut ? "bg-tomato text-white" : "bg-tomato/10 text-tomato hover:bg-tomato/20"}`}
          >
            Изчерпани ({soldOut})
          </Link>
        )}
        {(q || cat || onlyOut) && (
          <Link href="/admin/produkti" className={btn.ghost}>
            Изчисти
          </Link>
        )}
      </form>

      {rows.length > 0 && <BulkProductsBar />}

      <Panel>
        {rows.length === 0 ? (
          <p className="px-5 py-14 text-center text-ink-soft">Няма продукти по тези критерии.</p>
        ) : (
          <div className="overflow-x-auto p-1">
            <table className="w-full min-w-[48rem] text-[0.95rem]">
              <thead>
                <tr>
                  <th className={`${th} w-10`}>
                    <SelectAllProducts />
                  </th>
                  <th className={th}>Продукт</th>
                  <th className={`${th} hidden 2xl:table-cell`}>Наличност</th>
                  <th className={th}>Категория</th>
                  <th className={`${th} text-right`}>Цена</th>
                  <th className={`${th} min-w-36 text-right`}>Доставка</th>
                  <th className={`${th} text-right`}>Гледания</th>
                  <th className={`${th} text-right`}>Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map(({ product: p, brand, category }) => (
                  <tr key={p.id} className={`transition hover:bg-sand/60 ${p.active ? "" : "opacity-55"}`}>
                    <td className={td}>
                      <input type="checkbox" form={BULK_PRODUCTS_FORM} name="ids" value={p.id} aria-label={`Избери: ${p.name}`} className="block h-5 w-5 accent-[#2e2320]" />
                    </td>
                    <td className={td}>
                      <div className="flex items-center gap-3">
                        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-sand">
                          <ProductVisual product={{ ...p, brand }} size={96} className="h-10 w-10" />
                        </span>
                        <div className="min-w-0">
                          <Link href={`/admin/produkti/${p.id}`} className="line-clamp-1 font-medium hover:text-forest">
                            {p.name}
                          </Link>
                          <p className="truncate text-xs text-ink-soft">
                            {brand ?? "без марка"} · {p.unit} · № {p.sku}
                            {!p.active && " · скрит"}
                          </p>
                          {/* A column of its own only where it does not push the buttons at the end off the screen. */}
                          <div className="mt-1.5 2xl:hidden">
                            <StockButton product={stockOf(p)} />
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className={`${td} hidden 2xl:table-cell`}>
                      <StockButton product={stockOf(p)} />
                    </td>
                    <td className={`${td} text-ink-soft`}>{category}</td>
                    <td className={`${td} text-right tabular-nums`}>
                      <span className="font-semibold">{formatPrice(p.price)}</span>
                      {p.oldPrice && <span className="block text-xs text-ink-soft line-through">{formatPrice(p.oldPrice)}</span>}
                    </td>
                    <td className={`${td} text-right text-sm text-ink-soft`}>
                      <span className="flex justify-end">
                        {availabilityOf(p) === "available" ? "веднага" : <DeliveryPill product={{ availability: p.availability, deliveryTime: p.deliveryTime }} />}
                      </span>
                    </td>
                    <td className={`${td} text-right text-ink-soft tabular-nums`}>
                      <span className="inline-flex items-center gap-1.5">
                        <Eye className="h-4 w-4" aria-hidden />
                        {p.views}
                      </span>
                    </td>
                    <td className={td}>
                      <div className="flex justify-end">
                        <Link href={`/produkt/${p.slug}`} className="grid h-9 w-9 place-items-center rounded-full text-ink-soft transition hover:bg-sand hover:text-ink" aria-label={`Виж обявата: ${p.name}`} title="Виж обявата в сайта">
                          <ExternalLink className="h-4 w-4" />
                        </Link>
                        <Link href={`/admin/produkti/${p.id}`} className="grid h-9 w-9 place-items-center rounded-full text-ink-soft transition hover:bg-sand hover:text-ink" aria-label={`Редактирай: ${p.name}`} title="Редактирай">
                          <Pencil className="h-4 w-4" />
                        </Link>
                        {p.active && (
                          <Link href={`/admin/produkti/${p.id}#facebook`} className="grid h-9 w-9 place-items-center rounded-full text-ink-soft transition hover:bg-sand hover:text-ink" aria-label={`Пост в групата във Facebook: ${p.name}`} title="Пост в групата във Facebook">
                            <FacebookIcon className="h-4 w-4" />
                          </Link>
                        )}
                        <ToggleActive id={p.id} active={p.active} name={p.name} />
                        <DeleteButton id={p.id} name={p.name} kind="product" />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {pages > 1 && (
        <nav aria-label="Страници" className="mt-6 flex flex-wrap justify-center gap-1.5">
          {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
            <Link
              key={n}
              href={hrefFor(n)}
              aria-current={n === page ? "page" : undefined}
              className={`grid h-10 min-w-10 place-items-center rounded-full px-3 text-sm font-semibold ${n === page ? "bg-ink text-cream" : "bg-paper shadow-soft hover:bg-lime"}`}
            >
              {n}
            </Link>
          ))}
        </nav>
      )}
    </>
  );
}

export default function Page({ searchParams }: PageProps<"/admin/produkti">) {
  return (
    <Suspense fallback={<AdminSkeleton />}>
      <AdminProducts searchParams={searchParams} />
    </Suspense>
  );
}
