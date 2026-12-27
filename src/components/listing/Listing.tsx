import { SearchX } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { PageTitle } from "@/components/BandHeading";
import { ProductCard } from "@/components/product/ProductCard";
import { productGrid } from "@/components/product/product-grid";
import { ShareButton } from "@/components/ShareButton";
import { Breadcrumbs, btn } from "@/components/ui";
import { PER_PAGE } from "@/lib/listing";
import { FILTER_KEYS, oneParam, parseFilters, toListingFilters, type SearchParams } from "@/lib/listing-params";
import { listProducts, type ListingScope } from "@/lib/queries";
import { site } from "@/lib/site";
import { EndlessGrid } from "./EndlessGrid";
import { ListingShell } from "./ListingShell";

export function ListingHeader({
  crumbs,
  title,
  description,
  children,
}: {
  crumbs: { label: string; href?: string }[];
  title: string;
  description?: string | null;
  children?: ReactNode;
}) {
  return (
    <header className="mb-8">
      <div className="flex items-start justify-between gap-3">
        <Breadcrumbs items={crumbs} />
        {/* Sends the listing as it is shown now, with its filters and search words. */}
        <ShareButton title={`${title} · ${site.name}`} className="-mt-2 shrink-0" />
      </div>
      <PageTitle className="mt-5">{title}</PageTitle>
      {description && <p className="mt-3 max-w-2xl text-lg text-ink-soft">{description}</p>}
      {children}
    </header>
  );
}

export async function Listing({
  scope,
  searchParams,
  basePath,
  preserve,
  nav,
  emptyHint,
  orderLabel,
}: {
  scope: ListingScope;
  searchParams: SearchParams;
  basePath: string;
  preserve?: Record<string, string>;
  nav?: ReactNode;
  emptyHint?: string;
  /** What the page's own order is called, when it is not the shop's. */
  orderLabel?: string;
}) {
  const f = parseFilters(searchParams);
  const result = await listProducts(scope, toListingFilters(f));

  const hrefFor = (p: number) => {
    const qs = new URLSearchParams(preserve);
    for (const key of FILTER_KEYS) {
      const v = oneParam(searchParams[key]);
      if (v) qs.set(key, v);
    }
    if (p > 1) qs.set("page", String(p));
    const s = qs.toString();
    return s ? `${basePath}?${s}` : basePath;
  };
  // Another filter or order is another list, which starts from its beginning.
  const listKey = hrefFor(result.page);
  const query = new URLSearchParams({ scope: JSON.stringify(scope) });
  for (const key of FILTER_KEYS) {
    const v = oneParam(searchParams[key]);
    if (v) query.set(key, v);
  }

  return (
    <ListingShell
      basePath={basePath}
      preserve={preserve}
      total={result.total}
      current={{ categories: f.categories, brands: f.brands, origins: f.origins, min: f.min, max: f.max, only: f.only, sort: f.sort }}
      facets={{
        categories: result.facets.categories,
        subcategories: result.facets.subcategories,
        scopeTotal: result.facets.scopeTotal,
        // A filter that would keep everything, or nothing, is not offered.
        only: (
          [
            ["now", "Налични веднага", result.facets.atOnce],
            ["promo", "С намаление", result.facets.promo],
            ["new", "Нови", result.facets.fresh],
          ] as const
        )
          .filter(([key, , n]) => (n > 0 && n < result.facets.scopeTotal) || f.only.includes(key))
          .map(([key, label, n]) => ({ key, label, n })),
        brands: result.facets.brands,
        origins: result.facets.origins,
        priceMin: Math.floor(result.facets.priceMin / 100),
        priceMax: Math.ceil(result.facets.priceMax / 100),
      }}
      nav={nav}
      orderLabel={orderLabel}
    >
      {result.items.length === 0 ? (
        <div className="flex flex-col items-center rounded-tile bg-paper px-6 py-16 text-center shadow-soft">
          <span className="grid h-16 w-16 place-items-center rounded-full bg-sand">
            <SearchX className="h-7 w-7 text-ink-soft" strokeWidth={1.5} aria-hidden />
          </span>
          <p className="mt-5 font-display text-xl font-semibold">Няма намерени продукти</p>
          <p className="mt-2 max-w-sm text-ink-soft">{emptyHint ?? "Опитай да махнеш някой филтър или разгледай друга категория."}</p>
          <Link href={basePath + (preserve ? `?${new URLSearchParams(preserve)}` : "")} className={`${btn.primary} mt-6`}>
            Изчисти филтрите
          </Link>
        </div>
      ) : (
        <>
          {result.page > 1 && (
            // An old link, or one from Google, to a list's second or third page: the products before it are above.
            <p className="mb-6 flex justify-center">
              <Link href={hrefFor(1)} className={btn.ghost}>
                Към началото на списъка
              </Link>
            </p>
          )}
          <EndlessGrid
            key={listKey}
            listKey={listKey}
            query={query.toString()}
            nextHref={result.page < result.pages ? hrefFor(result.page + 1) : null}
            ids={result.items.map((p) => p.id)}
            cards={result.items.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
            skip={(result.page - 1) * PER_PAGE}
            total={result.total}
            // Arranging by hand makes sense in a category, in the shop's own order.
            sortable={Boolean(scope.categoryIds?.length) && f.sort === "popular"}
          />
        </>
      )}
    </ListingShell>
  );
}

export function ListingSkeleton() {
  return (
    <div className="grid gap-8 lg:grid-cols-[16.5rem_1fr]" aria-hidden>
      <div className="hidden h-96 animate-pulse rounded-card bg-sand lg:block" />
      <div>
        <div className="mb-5 h-10 w-40 animate-pulse rounded-full bg-sand" />
        <div className={productGrid}>
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="aspect-[4/5] animate-pulse rounded-card bg-sand" />
          ))}
        </div>
      </div>
    </div>
  );
}
