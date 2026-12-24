import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { ProductVisual } from "@/components/product/PackShot";
import { FacebookIcon, LogoArt } from "@/components/ui";
import { formatPrice } from "@/lib/format";
import type { GroupProduct } from "@/lib/group";
import { priceRange } from "@/lib/product-colors";
import { GROUP, site } from "@/lib/site";

/**
 * The Facebook group shown inside the shop, for the window and for the page /facebook: the facts anyone can check on
 * Facebook and what is ordered there. The way out to Facebook is one small link at the end. `products` is null
 * while they are on their way.
 */
export function GroupCard({ products, title: Title = "h2", titleId }: { products: GroupProduct[] | null; title?: "h1" | "h2"; titleId?: string }) {
  const Sub = Title === "h1" ? "h2" : "h3";
  return (
    <>
      <div className="grid h-36 place-items-center bg-gradient-to-br from-white via-[#fdf6f0] to-[#f1e4dc] px-6 sm:h-48">
        {/* The logo on white, as on the group's own cover. */}
        <LogoArt className="h-auto w-60 sm:w-80" />
      </div>
      <div className="px-5 pb-6 sm:px-8 sm:pb-8">
        <div className="flex items-end gap-3">
          <span className="-mt-6 grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-[#1467d6] text-white ring-4 ring-paper">
            <FacebookIcon className="h-7 w-7" />
          </span>
          <p className="pb-1 text-sm font-semibold text-[#1259bd]">Групата ни във Facebook</p>
        </div>
        <Title id={titleId} className="mt-3 font-display text-2xl font-semibold leading-tight tracking-tight text-ink sm:text-3xl">
          {site.facebookGroupName}
        </Title>

        <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
          {[
            [GROUP.members, "членове"],
            [GROUP.since, "създадена"],
            ["Публична", "всеки я вижда"],
          ].map(([value, what]) => (
            <div key={what} className="flex flex-col-reverse justify-end rounded-2xl bg-sand px-1.5 py-3">
              <dt className="mt-0.5 text-xs leading-tight text-ink-soft">{what}</dt>
              <dd className="text-[0.95rem] font-bold leading-tight text-ink sm:text-lg">{value}</dd>
            </div>
          ))}
        </dl>

        <p className="mt-4 leading-relaxed text-ink-soft">
          Магазинът тръгна оттук и зад него стоят същите хора. В групата се поръчва с коментар под снимката, а тук с няколко натискания.
        </p>

        {(products === null || products.length > 0) && (
          <section className="mt-6" aria-busy={products === null}>
            <Sub className="font-display text-lg font-semibold text-ink">Какво поръчват в групата</Sub>
            <p className="text-sm text-ink-soft">Най-много поръчки за последните 30 дни</p>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {products === null
                ? [0, 1, 2, 3].map((i) => <li key={i} className="h-[4.75rem] animate-pulse rounded-2xl bg-sand" />)
                : products.map((p) => {
                    const { min, max } = priceRange(p);
                    return (
                      <li key={p.id}>
                        <Link href={`/produkt/${p.slug}`} className="flex h-full items-center gap-3 rounded-2xl border border-line p-2 transition hover:bg-sand">
                          <span className="grid h-15 w-15 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#efefed]">
                            <ProductVisual product={p} size={96} className="h-15 w-15" />
                          </span>
                          <span className="min-w-0">
                            <span className="line-clamp-2 text-sm font-semibold leading-snug text-ink">{p.name}</span>
                            <span className="mt-0.5 block text-sm text-ink-soft">
                              <b className="font-bold tabular-nums text-ink">
                                {min < max && "от "}
                                {formatPrice(min)}
                              </b>{" "}
                              · {p.orders} поръчки
                            </span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
            </ul>
          </section>
        )}

        <p className="mt-6 text-sm leading-relaxed text-ink-soft">
          Броят членове е от Facebook, {GROUP.seen}{" "}
          <a href={site.facebookUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 py-1 font-medium text-ink underline underline-offset-2">
            Провери във Facebook
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
            <span className="sr-only"> (отваря се отделно)</span>
          </a>
        </p>
      </div>
    </>
  );
}
