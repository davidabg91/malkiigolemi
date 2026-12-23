import type { ReactNode } from "react";
import { type OrderStage, STAGE_LOOK } from "@/lib/order-look";

/**
 * The head of an order's page: where the order is, in the colour and with the picture of that stage. `small`: without
 * the picture, when what follows must be seen at once (the fields for the card).
 */
export function OrderHero({ stage, number, date, title, small = false, children }: { stage: OrderStage; number: string; date: string; title: string; small?: boolean; children: ReactNode }) {
  const { from, to, ink } = STAGE_LOOK[stage];
  if (small) {
    return (
      <section className="rounded-tile px-5 py-4 text-center shadow-soft lg:px-8 lg:text-left" style={{ background: `linear-gradient(165deg, ${from} 0%, ${from} 35%, ${to} 100%)`, color: ink }}>
        <h1 className="text-balance font-display text-xl font-bold leading-tight tracking-tight sm:text-2xl">{title}</h1>
        <p className="mt-1 text-sm opacity-90">
          {children} № {number}
        </p>
      </section>
    );
  }
  return (
    <section className="relative isolate overflow-hidden rounded-[2rem] shadow-lift lg:flex lg:min-h-[19rem] lg:items-center" style={{ background: `linear-gradient(165deg, ${from} 0%, ${from} 35%, ${to} 100%)`, color: ink }}>
      <div className="px-6 pt-8 text-center sm:px-10 sm:pt-10 lg:w-[56%] lg:py-10 lg:pr-0 lg:text-left">
        <p className="inline-flex flex-wrap items-center justify-center gap-x-2 rounded-full bg-white/60 px-4 py-1.5 text-sm font-semibold">
          <span>№ {number}</span>
          <span className="opacity-70">{date}</span>
        </p>
        <h1 className="mt-4 text-balance font-display text-[1.9rem] font-bold leading-[1.1] tracking-tight sm:text-4xl">{title}</h1>
        <p className="mx-auto mt-3 max-w-md text-pretty text-[1.02rem] leading-relaxed opacity-90 lg:mx-0">{children}</p>
      </div>
      {/* On a phone the picture is wider than the card and its sides are cut, so that what matters in it stays large. */}
      {/* eslint-disable-next-line @next/next/no-img-element -- a small static SVG */}
      <img
        src={`/order/${stage}.svg`}
        width={640}
        height={220}
        alt=""
        className="mt-3 h-44 w-full object-cover object-bottom sm:h-auto lg:absolute lg:bottom-0 lg:right-0 lg:-z-10 lg:mt-0 lg:w-[62%] lg:[mask-image:linear-gradient(90deg,transparent,#000_28%)]"
      />
    </section>
  );
}
