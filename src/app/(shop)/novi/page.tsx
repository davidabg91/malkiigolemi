import type { Metadata } from "next";
import { Suspense } from "react";
import { Listing, ListingHeader, ListingSkeleton } from "@/components/listing/Listing";
import { listingMeta } from "@/lib/page-meta";

export async function generateMetadata({ searchParams }: PageProps<"/novi">): Promise<Metadata> {
  return listingMeta(
    {
      title: "Нови продукти",
      description: "Последните попълнения в магазина: нови стоки за дома, кухнята, децата и красотата, с цени в евро и доставка в цяла България.",
      path: "/novi",
    },
    await searchParams,
  );
}

async function Content({ searchParams }: Pick<PageProps<"/novi">, "searchParams">) {
  return <Listing scope={{ isNew: true }} searchParams={await searchParams} basePath="/novi" />;
}

export default function Page({ searchParams }: PageProps<"/novi">) {
  return (
    <div className="container-shop pt-6 sm:pt-8">
      <ListingHeader crumbs={[{ label: "Нови продукти" }]} title="Нови продукти" description="Последните попълнения в магазина." />
      <Suspense fallback={<ListingSkeleton />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
