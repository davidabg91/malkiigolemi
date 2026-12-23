import "server-only";
import Stripe from "stripe";
import { stripe } from "./stripe";

/**
 * Whether a publishable key belongs to the shop's own Stripe account: with it, Stripe has to show one of the shop's
 * payments (the browser may read a payment with this key and the payment's own secret). Null when Stripe does not
 * answer. An account without any payment yet has nothing to check with, so its key is taken as it is.
 */
export async function isOwnKey(publishableKey: string): Promise<boolean | null> {
  try {
    const [payment] = (await stripe().paymentIntents.list({ limit: 1 }, { timeout: 8000, maxNetworkRetries: 1 })).data;
    if (!payment?.client_secret) return true;
    await new Stripe(publishableKey).paymentIntents.retrieve(payment.id, { client_secret: payment.client_secret }, { timeout: 8000, maxNetworkRetries: 1 });
    return true;
  } catch (e) {
    if (e instanceof Stripe.errors.StripeAuthenticationError || e instanceof Stripe.errors.StripeInvalidRequestError || e instanceof Stripe.errors.StripePermissionError) return false;
    console.error("Publishable key not checked", e);
    return null;
  }
}
