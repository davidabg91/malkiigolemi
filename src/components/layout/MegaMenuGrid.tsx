import { ChevronRight, Percent, Sparkles } from "lucide-react";
import Link from "next/link";
import type { HTMLAttributes, ReactNode } from "react";
import { CategoryIcon } from "@/components/ui";
import type { MenuCategory } from "./HeaderClient";

const COLUMNS = 3;

/** How tall a card is, counted in lines: its heading takes about two. */
const linesOf = (c: MenuCategory) => c.children.length + 2;

/**
 * Shares the categories out so that the columns end up about equally tall: the longest first, each into the
 * column that is shortest so far. Inside a column, and from column to column, the shop's own order is kept.
 */
function toColumns(categories: MenuCategory[]) {
  const order = new Map(categories.map((c, i) => [c.id, i]));
  const at = (c: MenuCategory) => order.get(c.id) ?? 0;
  const columns = Array.from({ length: Math.min(COLUMNS, categories.length) }, () => ({ lines: 0, items: [] as MenuCategory[] }));
  for (const c of [...categories].sort((a, b) => linesOf(b) - linesOf(a) || at(a) - at(b))) {
    const shortest = columns.reduce((best, column) => (column.lines < best.lines ? column : best));
    shortest.items.push(c);
    shortest.lines += linesOf(c);
  }
  for (const column of columns) column.items.sort((a, b) => at(a) - at(b));
  return columns.map((column) => column.items).sort((a, b) => at(a[0]) - at(b[0]));
}

function SmallTile({ href, icon, title, note, onClick, red = false }: { href: string; icon: ReactNode; title: string; note: string; onClick: () => void; red?: boolean }) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className={`group flex h-full items-center gap-3 rounded-2xl px-3.5 py-3 transition hover:-translate-y-0.5 ${red ? "bg-tomato text-white shadow-soft" : "text-ink raised"}`}
    >
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${red ? "bg-white/20" : "bg-sand"}`}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold leading-tight">{title}</span>
        <span className={`mt-0.5 block text-[0.8rem] leading-tight ${red ? "text-white/90" : "text-ink-soft"}`}>{note}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 opacity-50 transition group-hover:translate-x-0.5 group-hover:opacity-100" aria-hidden />
    </Link>
  );
}

/** What the „Категории“ button opens on a computer. `press` holds the admin's long press that starts the reordering. */
export function MegaMenuGrid({ categories, onNavigate, press }: { categories: MenuCategory[]; onNavigate: () => void; press: HTMLAttributes<HTMLDivElement> }) {
  const columns = toColumns(categories.filter((c) => c.children.length > 0));
  const single = categories.filter((c) => c.children.length === 0);

  return (
    <div className="flex items-stretch gap-4">
      {columns.map((column) => (
        <div key={column[0].id} className="flex min-w-0 flex-1 flex-col gap-4">
          {column.map((c) => (
            <div key={c.id} {...press} className="grow rounded-2xl p-3.5 raised">
              <Link href={`/kategoria/${c.slug}`} onClick={onNavigate} className="group flex items-center gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sand text-ink transition group-hover:scale-105">
                  <CategoryIcon name={c.icon} className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1 font-semibold leading-tight text-ink">{c.name}</span>
                <ChevronRight className="h-4 w-4 shrink-0 opacity-50 transition group-hover:translate-x-0.5 group-hover:opacity-100" aria-hidden />
              </Link>
              <ul className="mt-1.5 pl-[2.75rem]">
                {c.children.map((s) => (
                  <li key={s.slug}>
                    <Link
                      href={`/kategoria/${c.slug}/${s.slug}`}
                      onClick={onNavigate}
                      className="block rounded-lg px-2 py-1 text-sm leading-tight text-ink-soft transition hover:bg-sand hover:text-ink"
                    >
                      {s.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ))}

      <div className="flex min-w-0 flex-1 flex-col gap-4">
        {single.map((c) => (
          <div key={c.id} {...press} className="grow">
            <SmallTile
              href={`/kategoria/${c.slug}`}
              onClick={onNavigate}
              icon={<CategoryIcon name={c.icon} className="h-5 w-5" />}
              title={c.name}
              note={c.count === 1 ? "1 продукт" : `${c.count} продукта`}
            />
          </div>
        ))}
        <div className="grow">
          <SmallTile href="/novi" onClick={onNavigate} icon={<Sparkles className="h-5 w-5" aria-hidden />} title="Нови продукти" note="Току-що пристигнали" />
        </div>
        <div className="grow">
          <SmallTile red href="/promo" onClick={onNavigate} icon={<Percent className="h-5 w-5" aria-hidden />} title="Промоции" note="Намаления и цени за количество" />
        </div>
      </div>
    </div>
  );
}
