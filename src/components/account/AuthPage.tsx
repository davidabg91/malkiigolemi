import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageTitle } from "@/components/BandHeading";
import { getSession, safeNext } from "@/lib/auth";
import { enabledProviders, isProvider } from "@/lib/oauth";
import { LoginForm, RegisterForm } from "./AuthForms";
import { AuthPerksList, AuthPerksSide } from "./AuthPerks";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function Form({ mode, searchParams }: { mode: "login" | "register"; searchParams: SearchParams }) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? safeNext(sp.next, "") : "";
  const session = await getSession();
  if (session) redirect(next || (session.role === "admin" ? "/admin/produkti" : "/profil"));
  const providers = enabledProviders();
  // Set by the Google / Apple return address when the sign-in there did not work out.
  const failed = typeof sp.greshka === "string" && isProvider(sp.greshka) ? sp.greshka : undefined;
  return mode === "login" ? (
    <LoginForm next={next || undefined} providers={providers} failed={failed} />
  ) : (
    <RegisterForm next={next || undefined} providers={providers} />
  );
}

export function AuthPage({
  mode,
  title,
  text,
  searchParams,
}: {
  mode: "login" | "register";
  title: string;
  text: string;
  searchParams: SearchParams;
}) {
  return (
    <div className="container-shop pt-10 sm:pt-16">
      <div className="mx-auto grid max-w-6xl items-center xl:grid-cols-[1fr_28rem_1fr] xl:gap-6">
        <Suspense fallback={<div className="hidden xl:block" />}>
          <AuthPerksSide side="left" />
        </Suspense>
        <div className="mx-auto w-full max-w-md rounded-tile bg-paper p-7 shadow-soft sm:p-9">
          <PageTitle>{title}</PageTitle>
          <p className="mb-6 mt-3 text-ink-soft">{text}</p>
          <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-sand" aria-hidden />}>
            <Form mode={mode} searchParams={searchParams} />
          </Suspense>
        </div>
        <Suspense fallback={<div className="hidden xl:block" />}>
          <AuthPerksSide side="right" />
        </Suspense>
      </div>
      <Suspense>
        <AuthPerksList />
      </Suspense>
    </div>
  );
}
