import type { Metadata } from "next";
import { Suspense } from "react";
import { Listing, ListingHeader, ListingSkeleton } from "@/components/listing/Listing";
import { listingMeta } from "@/lib/page-meta";
import { QUICK_LISTS } from "@/lib/quick-links";

const title = "Безплатна доставка";

export async function generateMetadata({ searchParams }: PageProps<"/bezplatna-dostavka">): Promise<Metadata> {
  return listingMeta(
    {
      title,
      description: "Продукти с безплатна доставка при плащане с карта в сайта, независимо от сумата на поръчката. Избери си и поръчай онлайн от цяла България.",
      path: "/bezplatna-dostavka",
    },
    await searchParams,
  );
}

async function Content({ searchParams }: Pick<PageProps<"/bezplatna-dostavka">, "searchParams">) {
  return <Listing scope={QUICK_LISTS["/bezplatna-dostavka"]} searchParams={await searchParams} basePath="/bezplatna-dostavka" />;
}

export default function Page({ searchParams }: PageProps<"/bezplatna-dostavka">) {
  return (
    <div className="container-shop pt-6 sm:pt-8">
      <ListingHeader crumbs={[{ label: title }]} title={title} description="Тези продукти пътуват безплатно с посочения на тях куриер, когато платиш с карта в сайта. Цялата поръчка пътува с тях." />
      <Suspense fallback={<ListingSkeleton />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
