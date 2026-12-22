import { Truck } from "lucide-react";
import { connection } from "next/server";
import { Suspense } from "react";
import { FacebookIcon } from "@/components/ui";
import { getAdminAlerts } from "@/lib/admin-alerts";
import { getSession } from "@/lib/auth";
import { OrderByLine } from "@/components/season/OrderByLine";
import { getCategoryTree } from "@/lib/queries";
import { getEmptyQuickLinks } from "@/lib/quick-links";
import { getSeason } from "@/lib/season-settings";
import { FREE_SHIPPING_FROM, site } from "@/lib/site";
import { HeaderClient, type MenuCategory } from "./HeaderClient";

/**
 * Reads the session on the server, so the admin-only menu tools need no extra request from every
 * visitor's browser. Until it streams in, the plain header (no admin tools) is shown.
 */
async function SessionHeader({ tree, emptyLinks, hat }: { tree: MenuCategory[]; emptyLinks: string[]; hat: boolean }) {
  // Checking the session compares its expiry with the current time, so it must wait for the real request.
  await connection();
  const session = await getSession();
  const isAdmin = session?.role === "admin";
  return <HeaderClient tree={tree} emptyLinks={emptyLinks} isAdmin={isAdmin} hat={hat} adminAlerts={isAdmin ? await getAdminAlerts() : null} />;
}

export async function Header() {
  const [tree, emptyLinks, season] = await Promise.all([getCategoryTree(), getEmptyQuickLinks(), getSeason()]);
  const menu: MenuCategory[] = tree.map((c) => ({
    id: c.id,
    slug: c.slug,
    name: c.name,
    icon: c.icon,
    tone: c.tone,
    count: c.count,
    children: c.children.filter((s) => s.count > 0).map((s) => ({ slug: s.slug, name: s.name })),
  }));

  return (
    <>
      <div className="site-topbar relative z-[35]">
        {/* At Christmas: fir with baubles and small lights in the two corners (see christmas.css). */}
        <span className="xmas-corner xmas-corner-left" aria-hidden />
        <span className="xmas-corner xmas-corner-right" aria-hidden />
        {/* On phones only the free-delivery line; the Facebook link is in the menu and footer. */}
        <div className="site-topbar-row container-shop relative flex items-end justify-center gap-3 text-[0.84rem] font-semibold">
          {/* Before Christmas the free-delivery line takes turns with the last day to order (see christmas.css). */}
          <div className={`glass-pill ${season.orderBy ? "xmas-swap" : ""}`}>
            <p className="flex items-center gap-2">
              <Truck className="h-[1.2rem] w-[1.2rem]" strokeWidth={2.1} aria-hidden />
              <span className="whitespace-nowrap">
                Безплатна доставка над <b className="font-extrabold text-tomato">{FREE_SHIPPING_FROM / 100} €</b> с карта
              </span>
            </p>
            {season.orderBy && season.orderByLabel && <OrderByLine orderBy={season.orderBy} label={season.orderByLabel} />}
          </div>
          <a
            href={site.facebookUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Официална Facebook група на Поръчки за малки и големи"
            className="glass-pill hidden items-center gap-1.5 whitespace-nowrap transition hover:brightness-[0.97] md:flex"
          >
            <FacebookIcon className="h-3.5 w-3.5" />
            <span>Нашата общност:</span>
            <span>Facebook група</span>
          </a>
        </div>
      </div>
      <Suspense fallback={<HeaderClient tree={menu} emptyLinks={emptyLinks} isAdmin={false} hat={season.hat} />}>
        <SessionHeader tree={menu} emptyLinks={emptyLinks} hat={season.hat} />
      </Suspense>
    </>
  );
}
