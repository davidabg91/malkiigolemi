import type { Metadata } from "next";
import { Suspense } from "react";
import { Listing, ListingHeader, ListingSkeleton } from "@/components/listing/Listing";
import { listingMeta } from "@/lib/page-meta";
import { QUICK_LISTS } from "@/lib/quick-links";

const title = "Налични веднага";

export async function generateMetadata({ searchParams }: PageProps<"/nalichni">): Promise<Metadata> {
  return listingMeta(
    {
      title,
      description: "Продукти, които изпращаме веднага и не се чакат: за дома, кухнята, децата и красотата. Поръчай онлайн с доставка в цяла България.",
      path: "/nalichni",
    },
    await searchParams,
  );
}

async function Content({ searchParams }: Pick<PageProps<"/nalichni">, "searchParams">) {
  return <Listing scope={QUICK_LISTS["/nalichni"]} searchParams={await searchParams} basePath="/nalichni" />;
}

export default function Page({ searchParams }: PageProps<"/nalichni">) {
  return (
    <div className="container-shop pt-6 sm:pt-8">
      <ListingHeader crumbs={[{ label: title }]} title={title} description="Изпращаме ги веднага, не се чакат." />
      <Suspense fallback={<ListingSkeleton />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
