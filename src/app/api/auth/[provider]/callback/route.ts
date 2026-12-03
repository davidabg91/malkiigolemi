import { cookies } from "next/headers";
import { after, NextResponse, type NextRequest } from "next/server";
import { createSession, safeNext } from "@/lib/auth";
import { appleName, fetchProfile, findOrCreateUser, isProvider, providerEnabled, type Provider } from "@/lib/oauth";
import { notifyAdmins } from "@/lib/push";
import { OAUTH_COOKIE_PATH, oauthCookie } from "../shared";

type Answer = { code: string; state: string; error: string; user: string };

/** Step two: the provider sent the visitor back. Check the answer, find or make the account, sign in. */
async function finish(request: NextRequest, provider: Provider, answer: Answer) {
  const origin = request.nextUrl.origin;
  const jar = await cookies();
  const raw = jar.get(oauthCookie(provider))?.value;
  jar.delete({ name: oauthCookie(provider), path: OAUTH_COOKIE_PATH });

  let saved: { state?: unknown; nonce?: unknown; next?: unknown } = {};
  try {
    saved = raw ? JSON.parse(raw) : {};
  } catch {}
  const next = safeNext(saved.next, "");
  const back = (failed: boolean) => {
    const url = new URL("/vhod", origin);
    if (next) url.searchParams.set("next", next);
    if (failed) url.searchParams.set("greshka", provider);
    return NextResponse.redirect(url, 303);
  };

  // The person pressed "Cancel" at the provider: back to the form without a complaint.
  if (answer.error) return back(!/cancel|denied/i.test(answer.error));
  if (!answer.code || typeof saved.state !== "string" || typeof saved.nonce !== "string" || saved.state !== answer.state) {
    return back(true);
  }

  try {
    const profile = await fetchProfile(provider, origin, answer.code, saved.nonce);
    if (provider === "apple" && !profile.name) profile.name = appleName(answer.user);
    const { user, created } = await findOrCreateUser(profile);
    await createSession({ uid: user.id, role: user.role, name: user.name, email: user.email });
    if (created) {
      after(() => notifyAdmins("signup", { title: "Нова регистрация", body: `${user.name} · ${user.email}`, url: "/admin/potrebiteli", tag: "signup" }));
    }
    return NextResponse.redirect(new URL(next || (user.role === "admin" ? "/admin/produkti" : "/profil"), origin), 303);
  } catch (e) {
    console.error(`[oauth] ${provider} sign-in failed:`, e);
    return back(true);
  }
}

async function handle(request: NextRequest, ctx: RouteContext<"/api/auth/[provider]/callback">, read: () => Promise<(key: string) => string>) {
  const { provider } = await ctx.params;
  if (!isProvider(provider) || !providerEnabled(provider)) return NextResponse.redirect(new URL("/vhod", request.nextUrl.origin), 303);
  const get = await read();
  return finish(request, provider, { code: get("code"), state: get("state"), error: get("error"), user: get("user") });
}

/** Google comes back with the answer in the address. */
export function GET(request: NextRequest, ctx: RouteContext<"/api/auth/[provider]/callback">) {
  return handle(request, ctx, async () => (key) => request.nextUrl.searchParams.get(key) ?? "");
}

/** Apple posts the answer as a form. */
export function POST(request: NextRequest, ctx: RouteContext<"/api/auth/[provider]/callback">) {
  return handle(request, ctx, async () => {
    const form = await request.formData().catch(() => new FormData());
    return (key) => {
      const value = form.get(key);
      return typeof value === "string" ? value : "";
    };
  });
}
