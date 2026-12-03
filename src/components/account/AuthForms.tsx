"use client";

import { Eye, EyeOff, Loader2 } from "lucide-react";
import Link from "next/link";
import { useActionState, useId, useState } from "react";
import { login, register, type FormState } from "@/actions/auth";
import { btn } from "@/components/ui";
import type { Provider } from "@/lib/oauth";

// Field ids get a per-form prefix (useId): after moving between /vhod and /registratsiya
// the page left behind stays mounted, hidden, and fixed ids would then appear twice.

function PasswordField({ autoComplete, hint, uid }: { autoComplete: string; hint?: string; uid: string }) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <label htmlFor={`${uid}-password`} className="mb-1.5 block text-sm font-medium">
        Парола
      </label>
      <div className="relative">
        <input id={`${uid}-password`} name="password" type={show ? "text" : "password"} required autoComplete={autoComplete} className="field pr-12" aria-describedby={hint ? `${uid}-password-hint` : undefined} />
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full text-ink-soft hover:bg-sand hover:text-ink"
          aria-label={show ? "Скрий паролата" : "Покажи паролата"}
        >
          {show ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
        </button>
      </div>
      {hint && (
        <p id={`${uid}-password-hint`} className="mt-1.5 text-sm text-ink-soft">
          {hint}
        </p>
      )}
    </div>
  );
}

function ErrorNote({ state }: { state: FormState }) {
  if (!state?.error) return null;
  return (
    <p role="alert" className="rounded-2xl bg-tomato/10 px-4 py-3 text-sm font-medium text-tomato">
      {state.error}
    </p>
  );
}

function Submit({ pending, children }: { pending: boolean; children: string }) {
  return (
    <button type="submit" disabled={pending} className={`${btn.primary} w-full`}>
      {pending && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

function GoogleLogo() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
      <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.81Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.13 0-5.78-2.11-6.72-4.95H1.27v3.1A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.28 14.29a7.2 7.2 0 0 1 0-4.58v-3.1H1.27a12 12 0 0 0 0 10.78l4.01-3.1Z" />
      <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.61l4.01 3.1C6.22 6.88 8.87 4.77 12 4.77Z" />
    </svg>
  );
}

function AppleLogo() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden>
      <path d="M17.05 12.54c-.03-2.75 2.25-4.07 2.35-4.14-1.28-1.87-3.27-2.13-3.98-2.16-1.69-.17-3.3 1-4.16 1-.86 0-2.18-.97-3.59-.95-1.85.03-3.55 1.07-4.5 2.72-1.92 3.33-.49 8.25 1.38 10.95.91 1.32 2 2.8 3.43 2.75 1.38-.06 1.9-.89 3.56-.89 1.66 0 2.13.89 3.59.86 1.48-.03 2.42-1.34 3.33-2.67 1.05-1.53 1.48-3.02 1.5-3.1-.03-.01-2.88-1.1-2.91-4.37ZM14.31 4.46c.76-.92 1.27-2.2 1.13-3.46-1.09.04-2.41.73-3.19 1.64-.7.81-1.31 2.1-1.15 3.34 1.22.09 2.46-.62 3.21-1.52Z" />
    </svg>
  );
}

const SOCIAL = {
  google: { label: "Продължи с Google", logo: GoogleLogo, look: "border border-line bg-white text-ink hover:border-ink" },
  apple: { label: "Продължи с Apple", logo: AppleLogo, look: "bg-black text-white hover:bg-black/85" },
};

/**
 * „Продължи с Google / Apple“ above the form, for the providers whose keys are set. Plain links on purpose:
 * they lead to a route that answers with a redirect to the provider, not to a page of the shop.
 */
function SocialButtons({ providers, next, failed }: { providers: Provider[]; next?: string; failed?: Provider }) {
  if (providers.length === 0) return null;
  return (
    <div className="mb-5 space-y-3">
      {failed && (
        <p role="alert" className="rounded-2xl bg-tomato/10 px-4 py-3 text-sm font-medium text-tomato">
          Входът с {failed === "google" ? "Google" : "Apple"} не успя. Опитай отново или влез с имейл и парола.
        </p>
      )}
      {providers.map((provider) => {
        const { label, logo: Logo, look } = SOCIAL[provider];
        return (
          <a
            key={provider}
            href={`/api/auth/${provider}${next ? `?next=${encodeURIComponent(next)}` : ""}`}
            className={`flex h-12 w-full items-center justify-center gap-3 rounded-full px-6 font-semibold transition ${look}`}
          >
            <Logo />
            {label}
          </a>
        );
      })}
      <div className="flex items-center gap-3 pt-1 text-sm text-ink-soft" aria-hidden>
        <span className="h-px flex-1 bg-line" />
        или с имейл
        <span className="h-px flex-1 bg-line" />
      </div>
    </div>
  );
}

export function LoginForm({ next, providers = [], failed }: { next?: string; providers?: Provider[]; failed?: Provider }) {
  const [state, action, pending] = useActionState(login, undefined);
  const uid = useId();
  return (
    <>
    <SocialButtons providers={providers} next={next} failed={failed} />
    <form action={action} className="space-y-4">
      {next && <input type="hidden" name="next" value={next} />}
      <div>
        <label htmlFor={`${uid}-email`} className="mb-1.5 block text-sm font-medium">
          Имейл
        </label>
        <input id={`${uid}-email`} name="email" type="email" required autoComplete="email" defaultValue={state?.fields?.email} className="field" />
      </div>
      <PasswordField uid={uid} autoComplete="current-password" />
      <ErrorNote state={state} />
      <Submit pending={pending}>Вход</Submit>
      <p className="text-center text-sm text-ink-soft">
        Нямаш профил?{" "}
        <Link href={next ? `/registratsiya?next=${encodeURIComponent(next)}` : "/registratsiya"} className="font-semibold text-forest hover:underline">
          Регистрирай се
        </Link>
      </p>
    </form>
    </>
  );
}

export function RegisterForm({ next, providers = [] }: { next?: string; providers?: Provider[] }) {
  const [state, action, pending] = useActionState(register, undefined);
  const uid = useId();
  return (
    <>
    <SocialButtons providers={providers} next={next} />
    <form action={action} className="space-y-4">
      {next && <input type="hidden" name="next" value={next} />}
      <div>
        <label htmlFor={`${uid}-name`} className="mb-1.5 block text-sm font-medium">
          Име и фамилия
        </label>
        <input id={`${uid}-name`} name="name" required autoComplete="name" defaultValue={state?.fields?.name} className="field" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${uid}-email`} className="mb-1.5 block text-sm font-medium">
            Имейл
          </label>
          <input id={`${uid}-email`} name="email" type="email" required autoComplete="email" defaultValue={state?.fields?.email} className="field" />
        </div>
        <div>
          <label htmlFor={`${uid}-phone`} className="mb-1.5 block text-sm font-medium">
            Телефон
          </label>
          <input id={`${uid}-phone`} name="phone" type="tel" required autoComplete="tel" inputMode="tel" defaultValue={state?.fields?.phone} className="field" />
        </div>
      </div>
      <PasswordField uid={uid} autoComplete="new-password" hint="Поне 8 символа." />
      <ErrorNote state={state} />
      <Submit pending={pending}>Създай профил</Submit>
      <p className="text-center text-sm text-ink-soft">
        Вече имаш профил?{" "}
        <Link href={next ? `/vhod?next=${encodeURIComponent(next)}` : "/vhod"} className="font-semibold text-forest hover:underline">
          Влез
        </Link>
      </p>
    </form>
    </>
  );
}
