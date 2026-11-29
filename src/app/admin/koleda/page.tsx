import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminSkeleton, PageTitle, Panel } from "@/components/admin/bits";
import { SeasonForm } from "@/components/admin/SeasonForm";
import { requireAdmin } from "@/lib/auth";
import { seasonOn, sofiaDay } from "@/lib/season";
import { getSeasonSettings } from "@/lib/season-settings";

export const metadata: Metadata = { title: "Коледа" };

async function Season() {
  await requireAdmin();
  const saved = await getSeasonSettings();
  const today = sofiaDay();
  const now = seasonOn(saved, today);

  return (
    <>
      <PageTitle title="Коледа" sub="Празничната украса на магазина: сняг, лампички, натрупан сняг и шапка на логото. Пуска се и се спира оттук." />
      <p className={`mb-6 rounded-2xl px-4 py-3 text-sm font-medium ${now.active ? "bg-emerald-50 text-emerald-900" : "bg-sand text-ink"}`}>
        {now.active
          ? "Украсата се вижда в магазина в момента."
          : saved.enabled
            ? "Украсата е включена, но последният ѝ ден мина, затова не се вижда. Смени деня по-долу, за да я върнеш."
            : "Украсата е изключена."}
      </p>
      <Panel className="overflow-hidden">
        <SeasonForm initial={saved} today={today} />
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
