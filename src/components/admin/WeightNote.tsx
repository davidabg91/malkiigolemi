import { Scale } from "lucide-react";
import { goodsWeight, PACKING_KG, parcelWeight, type OrderWeight } from "@/lib/product-weight";

const kg = (n: number) => `${n.toLocaleString("bg-BG", { maximumFractionDigits: 3 })} кг`;

/** Under the weight of a new waybill: where the number comes from, and which products it leaves out. */
export function WeightNote({ weight, usual }: { weight: OrderWeight; usual: number }) {
  const goods = goodsWeight(weight, usual);
  return (
    <div className="mt-2 flex gap-2 rounded-xl bg-paper px-3 py-2.5 text-sm">
      <Scale className="mt-0.5 h-4 w-4 shrink-0 text-ink-soft" aria-hidden />
      <div className="min-w-0 flex-1">
        {weight.lines.length === 0 ? (
          <p>В продуктите не пише тегло или литри, затова се смятат за {kg(usual)}.</p>
        ) : (
          <>
            <p>
              Тегло по продуктите: <strong>{kg(weight.known)}</strong>
              {goods > weight.known && `, смятат се за ${kg(goods)}`}
            </p>
            <ul className="mt-1 space-y-1 text-xs text-ink-soft">
              {weight.lines.map((l, i) => (
                <li key={i} className="flex justify-between gap-3">
                  <span className="min-w-0">{l.name}</span>
                  <span className="shrink-0 whitespace-nowrap tabular-nums">
                    {l.qty} × {kg(l.grams / 1000)}
                  </span>
                </li>
              ))}
            </ul>
            {weight.unknown.length > 0 && <p className="mt-1.5 text-xs font-medium text-tomato">Без записано тегло, добави го, ако тежи: {weight.unknown.join(", ")}</p>}
          </>
        )}
        <p className="mt-1.5">
          С {kg(PACKING_KG)} за кашона и опаковката: <strong>{kg(parcelWeight(weight, usual))}</strong>
        </p>
      </div>
    </div>
  );
}
