import type { Metadata } from "next";
import { Suspense } from "react";
import { Listing, ListingHeader, ListingSkeleton } from "@/components/listing/Listing";
import { listingMeta } from "@/lib/page-meta";
import { getMostWantedIds } from "@/lib/recommend";

/** One full page of the listing. */
const HOW_MANY = 24;

const title = "Най-търсени";

export async function generateMetadata({ searchParams }: PageProps<"/nai-tarseni">): Promise<Metadata> {
  return listingMeta(
    {
      title,
      description: "Най-разглежданите продукти в магазина през последните две седмици: за дома, кухнята, децата и красотата, с доставка в цяла България.",
      path: "/nai-tarseni",
    },
    await searchParams,
  );
}

async function Content({ searchParams }: Pick<PageProps<"/nai-tarseni">, "searchParams">) {
  return <Listing scope={{ ids: await getMostWantedIds(HOW_MANY) }} searchParams={await searchParams} basePath="/nai-tarseni" orderLabel="Най-търсени" />;
}

export default function Page({ searchParams }: PageProps<"/nai-tarseni">) {
  return (
    <div className="container-shop pt-6 sm:pt-8">
      <ListingHeader crumbs={[{ label: title }]} title={title} description="Това, което клиентите разглеждат най-много в последните две седмици." />
      <Suspense fallback={<ListingSkeleton />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
