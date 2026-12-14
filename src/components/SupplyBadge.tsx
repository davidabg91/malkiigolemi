import { Clock, PackageCheck } from "lucide-react";
import type { Supply } from "@/lib/fb-supply";

const day = new Intl.DateTimeFormat("bg-BG", { timeZone: "Europe/Sofia", day: "numeric", month: "numeric" });

const STYLE: Record<Supply, string> = {
  arrived: "bg-[#cdebd3] text-[#0f3d26]",
  waiting: "bg-sand text-ink-soft",
};

/**
 * Whether the goods of one line of an order from the Facebook group are in the shop. The admin sees since when; the
 * customer (`forCustomer`, on the order's public page) sees only whether it has come.
 */
export function SupplyBadge({ state, since, forCustomer = false }: { state: Supply; since?: Date | null; forCustomer?: boolean }) {
  const here = state === "arrived";
  const Icon = here ? PackageCheck : Clock;
  const label = !here ? "Очаква се" : forCustomer ? "Пристигнал в магазина" : `В магазина${since ? ` от ${day.format(since)}` : ""}`;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${STYLE[state]}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {label}
    </span>
  );
}
