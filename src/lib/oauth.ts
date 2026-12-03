import "server-only";
import { eq } from "drizzle-orm";
import { createRemoteJWKSet, importPKCS8, jwtVerify, SignJWT } from "jose";
import { db } from "@/db";
import { users } from "@/db/schema";

/**
 * Sign-in with Google and with Apple (OpenID Connect, authorization-code flow), on top of the shop's own
 * session cookie. A provider is offered only when its keys are set in the environment, so the buttons
 * appear by themselves once the keys are added in Vercel:
 *
 *   Google: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
 *   Apple:  APPLE_CLIENT_ID (the Services ID), APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY (the .p8 file's text)
 *
 * The address each provider sends the visitor back to is `<site>/api/auth/<provider>/callback`.
 */

export const PROVIDERS = ["google", "apple"] as const;
export type Provider = (typeof PROVIDERS)[number];

export function isProvider(value: string): value is Provider {
  return (PROVIDERS as readonly string[]).includes(value);
}

const env = (name: string) => process.env[name]?.trim() || "";

export function providerEnabled(provider: Provider) {
  return provider === "google"
    ? Boolean(env("GOOGLE_CLIENT_ID") && env("GOOGLE_CLIENT_SECRET"))
    : Boolean(env("APPLE_CLIENT_ID") && env("APPLE_TEAM_ID") && env("APPLE_KEY_ID") && env("APPLE_PRIVATE_KEY"));
}

export function enabledProviders(): Provider[] {
  return PROVIDERS.filter(providerEnabled);
}

const CONFIG = {
  google: {
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    jwks: createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs")),
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    scope: "openid email profile",
  },
  apple: {
    authorize: "https://appleid.apple.com/auth/authorize",
    token: "https://appleid.apple.com/auth/token",
    jwks: createRemoteJWKSet(new URL("https://appleid.apple.com/auth/keys")),
    issuer: ["https://appleid.apple.com"],
    scope: "name email",
  },
};

const clientId = (provider: Provider) => env(provider === "google" ? "GOOGLE_CLIENT_ID" : "APPLE_CLIENT_ID");

export function callbackUrl(origin: string, provider: Provider) {
  return `${origin}/api/auth/${provider}/callback`;
}

/** Where to send the visitor to sign in. `state` and `nonce` come back and are checked against the cookie. */
export function authorizeUrl(provider: Provider, origin: string, state: string, nonce: string) {
  const url = new URL(CONFIG[provider].authorize);
  url.searchParams.set("client_id", clientId(provider));
  url.searchParams.set("redirect_uri", callbackUrl(origin, provider));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", CONFIG[provider].scope);
  url.searchParams.set("state", state);
  url.searchParams.set("nonce", nonce);
  // Apple hands over the name and e-mail only in a form it posts back; Google lets the person pick an account.
  if (provider === "apple") url.searchParams.set("response_mode", "form_post");
  else url.searchParams.set("prompt", "select_account");
  return url.toString();
}

/** Apple has no fixed secret: the "secret" is a short-lived token signed with the key from the developer account. */
async function appleClientSecret() {
  // Vercel keeps the line breaks of a pasted key; a key pasted on one line carries them as "\n".
  const pem = env("APPLE_PRIVATE_KEY").replace(/\\n/g, "\n");
  const key = await importPKCS8(pem, "ES256");
  return new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: env("APPLE_KEY_ID") })
    .setIssuer(env("APPLE_TEAM_ID"))
    .setSubject(env("APPLE_CLIENT_ID"))
    .setAudience("https://appleid.apple.com")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(key);
}

export type OAuthProfile = { provider: Provider; sub: string; email: string; emailVerified: boolean; name: string };

/** Trades the one-time code for the provider's signed statement of who signed in, and checks that statement. */
export async function fetchProfile(provider: Provider, origin: string, code: string, nonce: string): Promise<OAuthProfile> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: callbackUrl(origin, provider),
    client_id: clientId(provider),
    client_secret: provider === "google" ? env("GOOGLE_CLIENT_SECRET") : await appleClientSecret(),
  });
  const res = await fetch(CONFIG[provider].token, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body,
    cache: "no-store",
  });
  const json = (await res.json().catch(() => null)) as { id_token?: string; error?: string; error_description?: string } | null;
  if (!res.ok || !json?.id_token) {
    throw new Error(`${provider} token exchange failed (${res.status}): ${json?.error ?? "no id_token"} ${json?.error_description ?? ""}`);
  }

  const { payload } = await jwtVerify(json.id_token, CONFIG[provider].jwks, {
    issuer: CONFIG[provider].issuer,
    audience: clientId(provider),
  });
  if (payload.nonce !== nonce) throw new Error(`${provider} id_token nonce mismatch`);
  if (typeof payload.sub !== "string" || !payload.sub) throw new Error(`${provider} id_token has no subject`);

  return {
    provider,
    sub: payload.sub,
    email: typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "",
    // Apple sends the flag as the text "true".
    emailVerified: payload.email_verified === true || payload.email_verified === "true",
    name: typeof payload.name === "string" ? payload.name.trim() : "",
  };
}

/** The name Apple posts along with the first sign-in only: `{"name":{"firstName":"…","lastName":"…"}}`. */
export function appleName(raw: unknown) {
  if (typeof raw !== "string" || !raw) return "";
  try {
    const name = (JSON.parse(raw) as { name?: { firstName?: unknown; lastName?: unknown } }).name;
    return [name?.firstName, name?.lastName].filter((part): part is string => typeof part === "string" && Boolean(part.trim())).map((part) => part.trim()).join(" ");
  } catch {
    return "";
  }
}

export class OAuthAccountError extends Error {}

/**
 * The shop account behind a provider sign-in. Known provider id → that account. Otherwise an account with
 * the same e-mail is joined to it (only when the provider vouches for the e-mail), and failing that a new
 * account is made. `created` tells the caller to announce the registration.
 */
export async function findOrCreateUser(profile: OAuthProfile) {
  const column = profile.provider === "google" ? users.googleSub : users.appleSub;
  const key = profile.provider === "google" ? "googleSub" : "appleSub";

  const [linked] = await db.select().from(users).where(eq(column, profile.sub)).limit(1);
  if (linked) return { user: linked, created: false };

  if (!profile.email || !profile.emailVerified) {
    throw new OAuthAccountError(`${profile.provider} gave no verified e-mail`);
  }

  const [sameEmail] = await db.select().from(users).where(eq(users.email, profile.email)).limit(1);
  if (sameEmail) {
    const [user] = await db.update(users).set({ [key]: profile.sub }).where(eq(users.id, sameEmail.id)).returning();
    return { user, created: false };
  }

  const name = (profile.name || profile.email.split("@")[0]).slice(0, 80);
  // No password: the empty hash never matches, and the profile page offers to set one.
  const [user] = await db
    .insert(users)
    .values({ name, email: profile.email, passwordHash: "", [key]: profile.sub })
    .returning();
  return { user, created: true };
}
