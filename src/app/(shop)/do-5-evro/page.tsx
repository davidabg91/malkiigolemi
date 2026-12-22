import type { Metadata } from "next";
import { Suspense } from "react";
import { Listing, ListingHeader, ListingSkeleton } from "@/components/listing/Listing";
import { listingMeta } from "@/lib/page-meta";
import { QUICK_LISTS } from "@/lib/quick-links";

const title = "До 5 €";

export async function generateMetadata({ searchParams }: PageProps<"/do-5-evro">): Promise<Metadata> {
  return listingMeta(
    {
      title,
      description: "Полезни неща за дома, кухнята, децата и красотата на цена до 5 €. Добави ги към поръчката си с доставка в цяла България.",
      path: "/do-5-evro",
    },
    await searchParams,
  );
}

async function Content({ searchParams }: Pick<PageProps<"/do-5-evro">, "searchParams">) {
  return <Listing scope={QUICK_LISTS["/do-5-evro"]} searchParams={await searchParams} basePath="/do-5-evro" />;
}

export default function Page({ searchParams }: PageProps<"/do-5-evro">) {
  return (
    <div className="container-shop pt-6 sm:pt-8">
      <ListingHeader crumbs={[{ label: title }]} title={title} description="Малки и полезни неща на цена до 5 €." />
      <Suspense fallback={<ListingSkeleton />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
