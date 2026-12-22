import type { Metadata } from "next";
import { Suspense } from "react";
import { Listing, ListingHeader, ListingSkeleton } from "@/components/listing/Listing";
import { listingMeta } from "@/lib/page-meta";

export async function generateMetadata({ searchParams }: PageProps<"/promo">): Promise<Metadata> {
  return listingMeta(
    {
      title: "Промоции",
      description: "Намалени цени и оферти за количество за стоки за дома, кухнята, децата и красотата. Поръчай онлайн с доставка в цяла България.",
      path: "/promo",
    },
    await searchParams,
  );
}

async function Content({ searchParams }: Pick<PageProps<"/promo">, "searchParams">) {
  return <Listing scope={{ promo: true }} searchParams={await searchParams} basePath="/promo" />;
}

export default function Page({ searchParams }: PageProps<"/promo">) {
  return (
    <div className="container-shop pt-6 sm:pt-8">
      <ListingHeader crumbs={[{ label: "Промоции" }]} title="Промоции" description="Намалени цени и оферти за количество." />
      <Suspense fallback={<ListingSkeleton />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
