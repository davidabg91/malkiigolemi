import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/auth";
import { authorizeUrl, isProvider, providerEnabled } from "@/lib/oauth";
import { OAUTH_COOKIE_PATH, oauthCookie } from "./shared";

/** Step one of „Продължи с Google / Apple“: remember who is asking, then hand the visitor to the provider. */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/auth/[provider]">) {
  const { provider } = await ctx.params;
  const origin = request.nextUrl.origin;
  if (!isProvider(provider) || !providerEnabled(provider)) return NextResponse.redirect(new URL("/vhod", origin), 303);

  const state = crypto.randomUUID();
  const nonce = crypto.randomUUID();
  const next = safeNext(request.nextUrl.searchParams.get("next"), "");
  const apple = provider === "apple";
  (await cookies()).set(oauthCookie(provider), JSON.stringify({ state, nonce, next }), {
    httpOnly: true,
    // Apple answers with a form posted from its own site, and a "lax" cookie is not sent along with that.
    sameSite: apple ? "none" : "lax",
    secure: apple || process.env.NODE_ENV === "production",
    path: OAUTH_COOKIE_PATH,
    maxAge: 600,
  });
  return NextResponse.redirect(authorizeUrl(provider, origin, state, nonce), 303);
}
