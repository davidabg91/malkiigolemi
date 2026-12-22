import type { Metadata } from "next";
import { site } from "./site";

/**
 * What search engines and shared links read about a page that is not a product: its own title and description, its
 * one address (so the same page with ?something after it is not counted twice), and a picture. A page that sets its
 * own `openGraph` loses the shop's picture unless it is named here again.
 */
export function pageMeta({ title, description, path }: { title: string; description: string; path: string }): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      siteName: site.name,
      locale: "bg_BG",
      title,
      description,
      url: path,
      images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: site.name }],
    },
  };
}

/**
 * The same for a list of products. Its second, third… page holds other products, so each is a page of its own for
 * Google; one that is sorted or filtered shows the same products again and points at the plain list.
 */
export function listingMeta(page: { title: string; description: string; path: string }, searchParams: Record<string, string | string[] | undefined>): Metadata {
  const number = Math.floor(Number(searchParams.page)) || 1;
  const filtered = Object.keys(searchParams).some((k) => ["cat", "brand", "origin", "min", "max", "only", "sort"].includes(k));
  if (number < 2 || filtered) return pageMeta(page);
  return pageMeta({ title: `${page.title} – страница ${number}`, description: `Страница ${number}. ${page.description}`, path: `${page.path}?page=${number}` });
}
