import { ArrowRight, UserPlus } from "lucide-react";
import Link from "next/link";

/** What a profile gives, in one sentence. */
export function RegisterBanner() {
  return (
    <section
      aria-labelledby="register-banner-heading"
      className="flex flex-col justify-center rounded-tile bg-gradient-to-br from-forest-deep via-[#153424] to-[#0d2217] p-5 text-cream shadow-lift sm:p-7"
    >
      <div className="flex items-center gap-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-lime/15 text-lime">
          <UserPlus className="h-6 w-6" strokeWidth={1.75} aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 id="register-banner-heading" className="font-display text-xl font-semibold leading-tight">
            Безплатен профил
          </h2>
          <p className="mt-1 text-sm leading-snug text-cream/75">Точки за отстъпка, запазен адрес и следене на поръчките.</p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
        <Link href="/registratsiya" className="inline-flex h-11 items-center gap-2 rounded-full bg-lime px-5 text-sm font-bold text-ink transition hover:bg-lime-deep">
          Регистрирай се
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
        <Link href="/vhod" className="inline-flex h-11 items-center text-sm font-semibold text-lime underline-offset-4 hover:underline">
          Имам профил
        </Link>
      </div>
    </section>
  );
}
