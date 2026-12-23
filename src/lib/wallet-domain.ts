import "server-only";
import { site } from "./site";
import { stripe } from "./stripe";

/**
 * Apple Pay and Google Pay show in the panel on the order page (lib/card-panel.ts) only when Stripe knows the shop's
 * address as its own. On Stripe's page they need nothing.
 */
const ownDomain = async () => (await stripe().paymentMethodDomains.list({ domain_name: site.domain, limit: 1 }, { timeout: 5000, maxNetworkRetries: 1 })).data[0];

/** Once on, it stays on: Stripe is not asked again by this server. */
let ready = false;

/** Whether the wallets may show in the panel; null when Stripe does not answer. */
export async function walletsReady(): Promise<boolean | null> {
  if (ready) return true;
  try {
    const domain = await ownDomain();
    ready = Boolean(domain?.enabled && domain.apple_pay.status === "active");
    return ready;
  } catch (e) {
    console.error("Wallet domain not read", e);
    return null;
  }
}

export async function registerWalletDomain() {
  const domain = await ownDomain();
  if (!domain) await stripe().paymentMethodDomains.create({ domain_name: site.domain, enabled: true });
  else if (!domain.enabled) await stripe().paymentMethodDomains.update(domain.id, { enabled: true });
  else await stripe().paymentMethodDomains.validate(domain.id);
}
