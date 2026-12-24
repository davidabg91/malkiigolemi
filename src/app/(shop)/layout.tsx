import { Suspense } from "react";
import { ChatMount } from "@/components/chat/ChatMount";
import { GroupWindow } from "@/components/group/GroupWindow";
import { CartDrawer } from "@/components/layout/CartDrawer";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { RouteScrollTop } from "@/components/layout/RouteScrollTop";
import { FreshOnReturn } from "@/components/FreshOnReturn";
import { InstallBanner } from "@/components/InstallApp";
import { Snow } from "@/components/season/Snow";
import { SnowCapDefs } from "@/components/season/SnowCap";
import { MetaPixel } from "@/components/MetaPixel";
import { Tracker } from "@/components/Tracker";
import { getSeason } from "@/lib/season-settings";

export default async function ShopLayout({ children }: LayoutProps<"/">) {
  const season = await getSeason();
  // The Christmas decoration is styled from these classes alone (see christmas.css). The wrapper makes no
  // box of its own, so the page is laid out exactly as without it.
  const festive = [season.active && "xmas", season.lights && "xmas-lights", season.caps && "xmas-caps"].filter(Boolean).join(" ");
  return (
    <div className={`contents ${festive}`}>
      <Suspense fallback={null}>
        <RouteScrollTop />
        <Tracker />
        <MetaPixel />
        <FreshOnReturn />
        <InstallBanner />
        {season.snow && <Snow />}
      </Suspense>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-full focus:bg-ink focus:px-5 focus:py-3 focus:text-cream"
      >
        Към съдържанието
      </a>
      {season.caps && <SnowCapDefs />}
      <Header />
      <main id="main" className="flex-1">
        {children}
      </main>
      <Footer />
      <CartDrawer />
      <GroupWindow />
      <Suspense fallback={null}>
        <ChatMount />
      </Suspense>
    </div>
  );
}
