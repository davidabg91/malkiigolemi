import { ClipboardCheck, House, Package, ShoppingBag, Store, Truck } from "lucide-react";
import { STAGE_LOOK, stepLabels, stepOf, stepStages } from "@/lib/order-look";

/** Step tracker for an order, each step in its own colour; pickup orders end with "Взета" instead of "Доставена". */
export function OrderProgress({ status, pickup }: { status: string; pickup: boolean }) {
  if (status === "cancelled") return null;
  const icons = [ClipboardCheck, Package, pickup ? Store : Truck, pickup ? ShoppingBag : House];
  const colors = stepStages(pickup).map((s) => STAGE_LOOK[s].accent);
  const current = stepOf(status);

  return (
    <ol className="mt-5 grid grid-cols-4" aria-label="Статус на поръчката">
      {stepLabels(pickup).map((label, i) => {
        const Icon = icons[i];
        const done = i <= current;
        const now = i === current;
        return (
          <li key={label} className="relative flex flex-col items-center text-center" aria-current={now ? "step" : undefined}>
            {i > 0 && (
              <span
                className={`absolute right-[calc(50%+1.9rem)] top-[1.25rem] h-1 w-[calc(100%-3.8rem)] rounded-full ${done ? "" : "bg-line"}`}
                style={done ? { background: `linear-gradient(90deg, ${colors[i - 1]}, ${colors[i]})` } : undefined}
                aria-hidden
              />
            )}
            <span
              className={`grid h-11 w-11 place-items-center rounded-full ${done ? "text-white" : "bg-sand text-ink-soft/60"}`}
              style={done ? { background: colors[i], boxShadow: now ? `0 0 0 5px color-mix(in srgb, ${colors[i]} 22%, transparent)` : undefined } : undefined}
              aria-hidden
            >
              <Icon className="h-5 w-5" />
            </span>
            <span className={`mt-2.5 px-0.5 text-[0.75rem] leading-tight sm:text-[0.82rem] ${now ? "font-bold text-ink" : done ? "font-semibold text-ink" : "text-ink-soft"}`}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
