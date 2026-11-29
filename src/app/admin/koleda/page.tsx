import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminSkeleton, PageTitle, Panel } from "@/components/admin/bits";
import { SeasonForm } from "@/components/admin/SeasonForm";
import { requireAdmin } from "@/lib/auth";
import { getCategoryTree } from "@/lib/queries";
import { BANNER_PAGES, seasonOn, sofiaDay } from "@/lib/season";
import { getSeasonSettings } from "@/lib/season-settings";

export const metadata: Metadata = { title: "Коледа" };

async function Season() {
  await requireAdmin();
  const [saved, tree] = await Promise.all([getSeasonSettings(), getCategoryTree()]);
  const today = sofiaDay();
  const now = seasonOn(saved, today);
  // The saved page stays in the list even when its category has since been switched off.
  const links = [...BANNER_PAGES, ...tree.map((c) => ({ href: `/kategoria/${c.slug}`, label: `Категория: ${c.name}` }))];
  if (!links.some((l) => l.href === saved.bannerLink)) links.push({ href: saved.bannerLink, label: saved.bannerLink });

  return (
    <>
      <PageTitle title="Коледа" sub="Празничната украса на магазина: сняг, лампички, снежни шапки, шапка на логото и коледен банер. Пуска се и се спира оттук." />
      <p className={`mb-6 rounded-2xl px-4 py-3 text-sm font-medium ${now.active ? "bg-emerald-50 text-emerald-900" : "bg-sand text-ink"}`}>
        {now.active
          ? "Украсата се вижда в магазина в момента."
          : saved.enabled
            ? "Украсата е включена, но последният ѝ ден мина, затова не се вижда. Смени деня по-долу, за да я върнеш."
            : "Украсата е изключена."}
      </p>
      <Panel className="overflow-hidden">
        <SeasonForm initial={saved} today={today} links={links} />
      </Panel>
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<AdminSkeleton />}>
      <Season />
    </Suspense>
  );
}
