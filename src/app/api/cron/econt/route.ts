import { revalidateTag } from "next/cache";
import { db } from "@/db";
import { retireNewProducts } from "@/db/new-products";
import { pruneEvents } from "@/lib/analytics";
import { syncBoxNowParcels } from "@/lib/boxnow-shipments";
import { deleteOldCancelledOrders } from "@/lib/cancelled-orders";
import { settleForgottenCardOrders } from "@/lib/card-orders";
import { pruneLetters } from "@/lib/letters";
import { pruneOrderVisits } from "@/lib/order-events";
import { CATALOG_TAG } from "@/lib/queries";
import { syncShipments } from "@/lib/shipments";

/**
 * Daily check of every open Econt shipment (see vercel.json). Vercel sends CRON_SECRET as a bearer token;
 * without the secret set, nobody can trigger it. Page views refresh tracking in between (syncShipmentsIfStale).
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  // The same daily run clears visit statistics older than 90 days.
  await pruneEvents().catch((e) => console.error("pruneEvents failed:", e));
  await pruneOrderVisits().catch((e) => console.error("pruneOrderVisits failed:", e));
  // Addresses the weekly letter could not reach, and after a year whose its counts were.
  await pruneLetters().catch((e) => console.error("pruneLetters failed:", e));
  // Once a week the oldest products stop being „Ново“.
  await retireNewProducts(db)
    .then((n) => n > 0 && revalidateTag(CATALOG_TAG, { expire: 0 }))
    .catch((e) => console.error("retireNewProducts failed:", e));
  // Unpaid card orders whose end Stripe never reported.
  await settleForgottenCardOrders().catch((e) => console.error("settleForgottenCardOrders failed:", e));
  // Cancelled over 90 days ago, never paid and never sent.
  await deleteOldCancelledOrders().catch((e) => console.error("deleteOldCancelledOrders failed:", e));
  // BOX NOW reports by webhook; this daily pass catches anything a missed call left behind.
  const boxnow = await syncBoxNowParcels().catch((e) => {
    console.error("BOX NOW cron sync failed:", e);
    return null;
  });
  try {
    const checked = await syncShipments();
    return Response.json({ ok: true, checked, boxnow });
  } catch (e) {
    console.error("Econt cron sync failed:", e);
    return Response.json({ ok: false, error: e instanceof Error ? e.message : "failed" }, { status: 502 });
  }
}
