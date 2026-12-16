import { Truck } from "lucide-react";
import { connection } from "next/server";
import { Suspense } from "react";
import { FacebookIcon } from "@/components/ui";
import { getAdminAlerts } from "@/lib/admin-alerts";
import { getSession } from "@/lib/auth";
import { OrderByLine } from "@/components/season/OrderByLine";
import { getCategoryTree } from "@/lib/queries";
import { getSeason } from "@/lib/season-settings";
import { FREE_SHIPPING_SHORT, site } from "@/lib/site";
import { HeaderClient, type MenuCategory } from "./HeaderClient";

/**
 * Reads the session on the server, so the admin-only menu tools need no extra request from every
 * visitor's browser. Until it streams in, the plain header (no admin tools) is shown.
 */
async function SessionHeader({ tree, hat }: { tree: MenuCategory[]; hat: boolean }) {
  // Checking the session compares its expiry with the current time, so it must wait for the real request.
  await connection();
  const session = await getSession();
  const isAdmin = session?.role === "admin";
  return <HeaderClient tree={tree} isAdmin={isAdmin} hat={hat} adminAlerts={isAdmin ? await getAdminAlerts() : null} />;
}

export async function Header() {
  const [tree, season] = await Promise.all([getCategoryTree(), getSeason()]);
  const menu: MenuCategory[] = tree.map((c) => ({
    id: c.id,
    slug: c.slug,
    name: c.name,
    icon: c.icon,
    tone: c.tone,
    count: c.count,
    children: c.children.map((s) => ({ slug: s.slug, name: s.name })),
  }));

  return (
    <>
      <div className="site-topbar bg-forest-deep text-cream">
        {/* On phones only the free-delivery line, centred; the Facebook link is in the menu and footer. */}
        <div className="container-shop flex h-9 items-center justify-center text-[0.8rem] font-medium sm:justify-between">
          {/* Before Christmas the free-delivery line takes turns with the last day to order (see christmas.css). */}
          <div className={season.orderBy ? "xmas-swap" : undefined}>
            <p className="flex items-center gap-2">
              <Truck className="h-4 w-4" aria-hidden />
              <span className="whitespace-nowrap">{FREE_SHIPPING_SHORT}</span>
            </p>
            {season.orderBy && season.orderByLabel && <OrderByLine orderBy={season.orderBy} label={season.orderByLabel} />}
          </div>
          <a
            href={site.facebookUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Официална Facebook група на Поръчки за малки и големи"
            className="hidden items-center gap-1.5 whitespace-nowrap font-semibold text-cream/85 transition hover:text-white sm:flex"
          >
            <FacebookIcon className="h-3.5 w-3.5" />
            <span>Нашата общност:</span>
            <span>Facebook група</span>
          </a>
        </div>
        {/* The Christmas garland, hanging from the bar's lower edge; nothing without the decoration. */}
        <div className="xmas-garland" aria-hidden />
      </div>
      <Suspense fallback={<HeaderClient tree={menu} isAdmin={false} hat={season.hat} />}>
        <SessionHeader tree={menu} hat={season.hat} />
      </Suspense>
    </>
  );
}
