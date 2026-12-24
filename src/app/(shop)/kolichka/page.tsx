import type { Metadata } from "next";
import { PageTitle } from "@/components/BandHeading";
import { CartPage } from "@/components/checkout/CartPage";
import { Breadcrumbs } from "@/components/ui";

export const metadata: Metadata = { title: "Количка", robots: { index: false } };

export default function Page() {
  return (
    <div className="container-shop pt-6 sm:pt-8">
      <Breadcrumbs items={[{ label: "Количка" }]} />
      <PageTitle className="mb-6 mt-5 sm:mb-8">Количка</PageTitle>
      <CartPage />
    </div>
  );
}
