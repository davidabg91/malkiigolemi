import { Clock, PackageCheck, Truck } from "lucide-react";
import type { Supply } from "@/lib/fb-supply";

const day = new Intl.DateTimeFormat("bg-BG", { timeZone: "Europe/Sofia", day: "numeric", month: "numeric" });

const STYLE: Record<Supply, string> = {
  arrived: "bg-[#cdebd3] text-[#0f3d26]",
  ordered: "bg-[#e2ecfb] text-[#1b3f7a]",
  waiting: "bg-sand text-ink-soft",
};

/**
 * Where the goods of one line of an order from the Facebook group are: in the shop, ordered from the supplier, or
 * waiting to be ordered. The admin sees the dates; the customer (`forCustomer`, on the order's public page) sees
 * only whether it has come.
 */
export function SupplyBadge({ state, since, forCustomer = false }: { state: Supply; since?: Date | null; forCustomer?: boolean }) {
  const Icon = state === "arrived" ? PackageCheck : state === "ordered" ? Truck : Clock;
  const label = forCustomer
    ? state === "arrived"
      ? "Пристигнал в магазина"
      : state === "ordered"
        ? "Поръчан, очаква се"
        : "Очаква се"
    : state === "arrived"
      ? `В магазина${since ? ` от ${day.format(since)}` : ""}`
      : state === "ordered"
        ? `Поръчано${since ? ` на ${day.format(since)}` : ""}, на път`
        : "Чака поръчка от доставчика";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${STYLE[state]}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {label}
    </span>
  );
}
