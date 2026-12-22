import { ArrowUpRight } from "lucide-react";
import { FacebookIcon } from "@/components/ui";
import { site } from "@/lib/site";

/** The way to the Facebook group, in one sentence; the whole story is on /facebook. */
export function FacebookSection() {
  return (
    <section
      aria-labelledby="fb-community-heading"
      className="flex flex-col justify-center rounded-tile border border-sky-100 bg-gradient-to-br from-sky-50/70 via-white to-cyan-50/50 p-5 shadow-soft sm:p-7"
    >
      <div className="flex items-center gap-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#1467d6] text-white">
          <FacebookIcon className="h-6 w-6" />
        </span>
        <div className="min-w-0">
          <h2 id="fb-community-heading" className="font-display text-xl font-semibold leading-tight text-ink">
            Групата ни във Facebook
          </h2>
          <p className="mt-1 text-sm leading-snug text-ink-soft">Над 30 000 членове. Там тръгнахме и там показваме новите стоки.</p>
        </div>
      </div>
      <div className="mt-4">
        <a
          href={site.facebookUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-11 items-center gap-2 rounded-full bg-[#1467d6] px-5 text-sm font-semibold text-white transition hover:bg-[#1259bd]"
        >
          Към групата
          <ArrowUpRight className="h-4 w-4" aria-hidden />
        </a>
      </div>
    </section>
  );
}
