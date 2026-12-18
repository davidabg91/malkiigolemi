import type Stripe from "stripe";
import { checkoutExpired } from "@/lib/card-orders";
import { isStorePayment, recordStorePayment } from "@/lib/store-payments";
import { recordPayment, stripe, stripeConfigured } from "@/lib/stripe";

/** Stripe calls this when a card payment succeeds or a payment page expires (Stripe → Developers → Webhooks). */
export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !stripeConfigured()) return new Response("Stripe is not configured", { status: 503 });

  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(await request.text(), request.headers.get("stripe-signature") ?? "", secret);
  } catch {
    return new Response("Invalid signature", { status: 400 });
  }

  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      if (isStorePayment(event.data.object)) await recordStorePayment(event.data.object);
      else await recordPayment(event.data.object);
      break;
    case "checkout.session.expired":
      await checkoutExpired(event.data.object);
      break;
  }
  return Response.json({ received: true });
}
