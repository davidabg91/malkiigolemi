import type { Metadata } from "next";
import { GroupCard } from "@/components/group/GroupCard";
import { ShareButton } from "@/components/ShareButton";
import { Breadcrumbs } from "@/components/ui";
import { getGroupFavourites } from "@/lib/group";
import { pageMeta } from "@/lib/page-meta";
import { GROUP, site } from "@/lib/site";

export const metadata: Metadata = pageMeta({
  title: "Facebook група",
  description: `Facebook групата „${site.facebookGroupName}“: публична, с ${GROUP.members} членове, от 2020 г. Виж какво поръчват хората в нея.`,
  path: "/facebook",
});

export default async function FacebookPage() {
  const products = await getGroupFavourites();
  return (
    <div className="container-shop max-w-2xl pt-6 sm:pt-8">
      <div className="flex items-start justify-between gap-3">
        <Breadcrumbs items={[{ label: "Facebook група" }]} />
        <ShareButton title={`Facebook група · ${site.name}`} className="-mt-2 shrink-0" />
      </div>
      <div className="mt-6 overflow-hidden rounded-tile bg-paper shadow-lift">
        <GroupCard products={products} title="h1" />
      </div>
    </div>
  );
}
