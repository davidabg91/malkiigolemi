import { CircleAlert, CircleHelp, Clock, CreditCard, Eye, Mail, Phone, ShoppingBasket } from "lucide-react";
import { Suspense } from "react";
import type { Order } from "@/db/schema";
import { dayAndTime } from "@/lib/format";
import { orderAwaitingSubject } from "@/lib/order-mail";
import { unpaidStory, type StoryStep } from "@/lib/unpaid-story";
import { MailPreview } from "./MailPreview";

const LOOK: Record<StoryStep["kind"], { icon: typeof Mail; tone: string }> = {
  order: { icon: ShoppingBasket, tone: "bg-paper text-ink" },
  mail: { icon: Mail, tone: "bg-[#0f3d26] text-white" },
  call: { icon: Phone, tone: "bg-[#0f3d26] text-white" },
  visit: { icon: Eye, tone: "bg-[#cdebd3] text-[#0f3d26]" },
  pay: { icon: CreditCard, tone: "bg-[#cdebd3] text-[#0f3d26]" },
  bad: { icon: CircleAlert, tone: "bg-[#ffd9d3] text-[#7a120d]" },
  unknown: { icon: CircleHelp, tone: "bg-paper text-ink-soft" },
  next: { icon: Clock, tone: "border border-dashed border-ink/40 text-ink-soft" },
};

async function Steps({ order }: { order: Order }) {
  const steps = await unpaidStory(order);
  const now = new Date();
  return (
    <ol className="mt-2 space-y-3">
      {steps.map((s, i) => {
        const { icon: Icon, tone } = LOOK[s.kind];
        const time = s.at && (s.kind === "next" ? dayAndTime(s.at, now).replace(", ", " около ") : dayAndTime(s.at, now));
        return (
          <li key={i} className="flex items-start gap-3">
            <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${tone}`}>
              <Icon className="h-4 w-4" aria-hidden />
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <p className={`leading-snug ${s.kind === "next" || s.kind === "unknown" ? "" : "font-semibold"}`}>{s.text}</p>
              {(time || s.times > 1) && (
                <p className="mt-0.5 text-xs opacity-75">{s.times > 1 ? `${s.times} пъти${time ? `, последно ${time}` : ""}` : time}</p>
              )}
              {s.mail && <MailPreview src={`/api/admin/order-mail/${order.id}`} to={order.email} subject={orderAwaitingSubject(order.number)} label={s.mail === "sent" ? "Виж имейла" : "Виж как ще изглежда"} />}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** What was done to have an unpaid card order finished, step by step, inside the coloured box on the order's page. */
export function UnpaidStory({ order }: { order: Order }) {
  return (
    <section className="-ml-8 mt-4 border-t border-ink/15 pt-3" aria-labelledby="unpaid-story-title">
      <h2 id="unpaid-story-title" className="font-semibold">
        Какво е направено досега
      </h2>
      <Suspense fallback={<div className="mt-2 h-40 animate-pulse rounded-2xl bg-ink/5" aria-label="Зарежда се" />}>
        <Steps order={order} />
      </Suspense>
    </section>
  );
}
