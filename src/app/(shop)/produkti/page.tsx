import type { Metadata } from "next";
import { Suspense } from "react";
import { Listing, ListingHeader, ListingSkeleton } from "@/components/listing/Listing";
import { listingMeta } from "@/lib/page-meta";

export async function generateMetadata({ searchParams }: PageProps<"/produkti">): Promise<Metadata> {
  return listingMeta(
    {
      title: "Всички продукти",
      description: "Всичко за дома, кухнята, децата и красотата на едно място: разгледай целия асортимент с цени в евро и поръчай с доставка до офис, адрес или автомат.",
      path: "/produkti",
    },
    await searchParams,
  );
}

async function Content({ searchParams }: Pick<PageProps<"/produkti">, "searchParams">) {
  return <Listing scope={{}} searchParams={await searchParams} basePath="/produkti" />;
}

export default function Page({ searchParams }: PageProps<"/produkti">) {
  return (
    <div className="container-shop pt-6 sm:pt-8">
      <ListingHeader crumbs={[{ label: "Всички продукти" }]} title="Всички продукти" description="Целият асортимент на едно място — филтрирай по марка, произход и цена." />
      <Suspense fallback={<ListingSkeleton />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
