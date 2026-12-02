"use client";

import { Loader2, PackageCheck } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import { markLineArrived, unmarkLineArrived } from "@/actions/facebook";

/**
 * „Пристигна“ next to a product of an order from the Facebook group that is not in the shop yet: one tap marks it
 * as here. When it is the last thing a pickup order waits for, the tap also makes the order „Готова за взимане“
 * and sends the customer the message, so it asks first. Any other tap can be taken back from the note it shows.
 */
export function LineArrivedButton({ lineId, name, last, pickup }: { lineId: number; name: string; last: boolean; pickup: boolean }) {
  const [pending, start] = useTransition();

  const press = () => {
    if (last && pickup && !confirm(`„${name}“ е последното, което поръчката чака. Тя става „Готова за взимане“ и клиентът получава съобщение. Продължи?`)) return;
    start(async () => {
      const result = await markLineArrived(lineId);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (result.final) {
        toast.success(result.message, { duration: 8000 });
        return;
      }
      toast.success(`„${name}“: ${result.message}`, {
        duration: 12000,
        action: {
          label: "Върни",
          onClick: () => {
            void unmarkLineArrived(lineId, result.at).then((back) =>
              back.ok ? toast.info(`„${name}“ пак чака да пристигне.`) : toast.error("Не може да се върне: поръчката вече е готова или е променена."),
            );
          },
        },
      });
    });
  };

  return (
    <button
      type="button"
      onClick={press}
      disabled={pending}
      title="Отбележи, че продуктът е в магазина"
      className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-forest px-3 py-1 text-xs font-semibold text-white shadow-soft transition hover:bg-forest-deep disabled:opacity-60"
    >
      {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <PackageCheck className="h-3.5 w-3.5" aria-hidden />}
      Пристигна
    </button>
  );
}
