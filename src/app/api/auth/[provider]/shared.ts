import type { Provider } from "@/lib/oauth";

/** The short-lived cookie that ties the provider's answer to the browser that asked. */
export const oauthCookie = (provider: Provider) => `limona_oauth_${provider}`;
export const OAUTH_COOKIE_PATH = "/api/auth";
