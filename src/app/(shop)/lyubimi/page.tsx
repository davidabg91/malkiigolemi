import type { Metadata } from "next";
import { PageTitle } from "@/components/BandHeading";
import { WishlistPage } from "@/components/checkout/CartPage";
import { Breadcrumbs } from "@/components/ui";

export const metadata: Metadata = { title: "Любими продукти", robots: { index: false } };

export default function Page() {
  return (
    <div className="container-shop pt-6 sm:pt-8">
      <Breadcrumbs items={[{ label: "Любими" }]} />
      <PageTitle className="mb-6 mt-5 sm:mb-8">Любими продукти</PageTitle>
      <WishlistPage />
    </div>
  );
}
