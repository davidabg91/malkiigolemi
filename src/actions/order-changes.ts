"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { assertAdmin } from "@/lib/auth";
import { type OrderChange, reviewOrderChange, type ReviewResult, saveOrderChange, separateOrder } from "@/lib/order-changes";
import { sendOrderChanged } from "@/lib/order-mail";
import { DELIVERY_METHODS, type DeliveryId } from "@/lib/site";

const changeSchema = z.object({
  mergeIds: z.array(z.number().int().positive()).max(20),
  delivery: z
    .object({
      delivery: z.enum(DELIVERY_METHODS.map((m) => m.id) as [DeliveryId, ...DeliveryId[]]),
      courier: z.string().trim().max(20).nullable(),
      officeCode: z.string().trim().max(40).nullable(),
      city: z.string().trim().max(80),
      address: z.string().trim().max(200),
    })
    .nullable(),
  fee: z.enum(["keep", "charge"]).optional(),
});

/** What the admin's change of an order would do, shown before anything is saved. */
export async function reviewChangeAction(orderId: number, change: OrderChange): Promise<ReviewResult> {
  await assertAdmin();
  const parsed = changeSchema.safeParse(change);
  return parsed.success ? reviewOrderChange(orderId, parsed.data) : { ok: false, error: "Провери избраното и опитай отново." };
}

/** Saves the change as it was shown (`seen` of its review). `notify`: the customer gets an e-mail about it. */
export async function saveChangeAction(orderId: number, change: OrderChange, seen: string, notify: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  await assertAdmin();
  const parsed = changeSchema.safeParse(change);
  if (!parsed.success) return { ok: false, error: "Провери избраното и опитай отново." };
  const result = await saveOrderChange(orderId, parsed.data, String(seen));
  // Also when it was refused: the page then shows the order as it is now.
  refresh();
  if (!result.ok) return { ok: false, error: result.error };
  if (notify === true) after(() => sendOrderChanged(orderId, result));
  return { ok: true };
}

/** "Раздели обратно": the other order is on its own again. */
export async function separateOrderAction(mainId: number, otherId: number): Promise<{ ok?: boolean; error?: string } | undefined> {
  await assertAdmin();
  const result = await separateOrder(mainId, otherId);
  refresh();
  return result.ok ? { ok: true } : { error: result.error };
}
