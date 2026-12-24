import Link from "next/link";
import type { ReactNode } from "react";
import { CATEGORY_ICONS } from "./category-icons";

const base =
  "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition duration-200 active:scale-[.98] disabled:pointer-events-none disabled:opacity-50";

export const btn = {
  primary: `${base} h-12 bg-forest px-6 text-white hover:bg-forest-deep`,
  lime: `${base} h-12 bg-lime px-6 text-ink hover:bg-lime-deep`,
  ghost: `${base} h-12 border border-line bg-paper px-6 text-ink hover:border-ink`,
  dark: `${base} h-12 bg-ink px-6 text-cream hover:bg-forest-deep`,
  outlineLight: `${base} h-12 border border-cream/30 px-6 text-cream hover:border-cream hover:bg-cream/10`,
  sm: `${base} h-10 border border-line bg-paper px-4 text-sm text-ink hover:border-ink`,
  // Small variants with their own colours: adding bg-/text- classes to `sm` clashes with its bg-paper/text-ink.
  smPrimary: `${base} h-10 bg-forest px-4 text-sm text-white hover:bg-forest-deep`,
  smDark: `${base} h-10 bg-ink px-4 text-sm text-cream hover:bg-forest-deep`,
  smDanger: `${base} h-10 border border-line bg-paper px-4 text-sm text-tomato hover:border-tomato`,
};

export { CATEGORY_ICONS };

export function CategoryIcon({ name, className }: { name: string; className?: string }) {
  const Icon = CATEGORY_ICONS[name] ?? CATEGORY_ICONS.ShoppingBasket;
  return <Icon className={className} aria-hidden strokeWidth={1.75} />;
}

import { site } from "@/lib/site";

/** Official storefront emblem from the logo */
export function ShopMark({ className = "" }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/logo-emblem-256.webp"
      loading="lazy"
      alt="Поръчки за малки и големи"
      className={`inline-block select-none object-contain ${className}`}
      aria-hidden
    />
  );
}

/** Backward-compatible alias for places that previously referenced LemonMark */
export const LemonMark = ShopMark;

export function FacebookIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden xmlns="http://www.w3.org/2000/svg">
      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
    </svg>
  );
}

/** `festive`: the Christmas logo with the two Santas (Админ → Коледа), drawn larger because its words take up less of it. */
export function Logo({ className = "", light = false, festive = false, header = false }: { className?: string; light?: boolean; festive?: boolean; header?: boolean }) {
  if (light) {
    return (
      <Link
        href="/"
        aria-label={`${site.name} — начало`}
        className={`group/logo inline-flex items-center rounded-2xl bg-white px-3.5 py-1.5 shadow-sm transition hover:bg-white/95 hover:scale-[1.02] ${className}`}
      >
        <span className="relative inline-flex min-w-0">
          <LogoArt festive={festive} className={festive ? "h-14 w-auto sm:h-16" : "h-8 w-auto min-[400px]:h-9 sm:h-10"} />
        </span>
      </Link>
    );
  }

  return (
    <Link
      href="/"
      aria-label={`${site.name} — начало`}
      className={`group/logo inline-flex items-center transition-transform duration-300 hover:scale-[1.02] ${className}`}
    >
      <span className="relative inline-flex min-w-0">
        {/* In the phone header the logo is as wide as .site-header-logo says (globals.css). */}
        <LogoArt
          festive={festive}
          large={header}
          className={
            festive
              ? header
                ? "h-auto w-full md:h-[4.75rem] md:w-auto md:max-w-none"
                : "h-[3.9rem] w-auto"
              : header
                ? "h-auto w-full md:h-14 md:w-auto md:max-w-none"
                : "h-11 w-auto sm:h-14"
          }
        />
      </span>
    </Link>
  );
}

/** The height of the Christmas logo when it is 1036 wide, as the ordinary one is in `width` and `height` below. */
const LOGO_XMAS_H = 325;

/**
 * The official store logo. The files are made from the originals in scripts/logo (scripts/small-logos.mjs);
 * `width` and `height` are the originals', which only give the browser the shape.
 */
export function LogoArt({ className = "", festive = false, large = false }: { className?: string; festive?: boolean; large?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a small fixed logo, sized by the caller
    <img
      src={festive ? "/logo-xmas-640.webp" : "/logo-640.webp"}
      // Across three quarters of a phone's screen the small copy is not sharp enough on the finest screens.
      srcSet={large ? (festive ? "/logo-xmas-640.webp 640w, /logo-xmas.webp 1080w" : "/logo-640.webp 640w, /logo.webp 1080w") : undefined}
      sizes={large ? "(width < 48rem) min(75vw, 20rem), 15rem" : undefined}
      alt="Поръчки за малки и големи"
      width={1036}
      height={festive ? LOGO_XMAS_H : 291}
      className={`select-none object-contain ${className}`}
      loading="eager"
      decoding="async"
    />
  );
}

export function SectionHeading({
  eyebrow,
  title,
  action,
  id,
}: {
  id?: string;
  eyebrow?: string;
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 flex items-end justify-between gap-4 sm:mb-8">
      <div>
        {eyebrow && (
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-forest">{eyebrow}</p>
        )}
        <h2 id={id} className="font-display text-2xl font-semibold leading-tight tracking-tight sm:text-[2rem]">
          {title}
        </h2>
      </div>
      {action}
    </div>
  );
}

/** `slim`: one line that is swiped sideways below a computer's width, without the page itself at its end. */
export function Breadcrumbs({ items, slim = false }: { items: { label: string; href?: string }[]; slim?: boolean }) {
  return (
    <nav aria-label="Навигационна пътека" className={`text-sm text-ink-soft ${slim ? "min-w-0" : ""}`}>
      <ol className={`flex items-center gap-x-2 gap-y-1 ${slim ? "max-lg:overflow-x-auto max-lg:whitespace-nowrap max-lg:[scrollbar-width:none] lg:flex-wrap" : "flex-wrap"}`}>
        <li>
          <Link href="/" className="hover:text-ink">
            Начало
          </Link>
        </li>
        {items.map((it) => (
          <li key={it.label} className={`flex items-center gap-2 ${slim && !it.href ? "max-lg:hidden" : ""}`}>
            <span aria-hidden>/</span>
            {it.href ? (
              <Link href={it.href} className="hover:text-ink">
                {it.label}
              </Link>
            ) : (
              <span className="text-ink" aria-current="page">
                {it.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
