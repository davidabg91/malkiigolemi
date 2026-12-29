"use server";

import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { refresh } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { assertAdmin } from "@/lib/auth";
import { type EditReviewResult, markSettled, type OrderEdit, reviewOrderEdit, saveOrderEdit, type ShippingAnswer } from "@/lib/order-edit";
import { sendOrderChanged } from "@/lib/order-mail";
import { MAX_COLOR_LENGTH } from "@/lib/product-colors";
import { sofiaDay } from "@/lib/season";
import { checkShipDay, MAX_ADMIN_NOTE } from "@/lib/ship-day";

type Done = { ok: true } | { ok: false; error: string };
const WRONG = { ok: false, error: "Провери избраното и опитай отново." } as const;

const editSchema = z.object({
  lines: z.array(z.object({ id: z.number().int().positive(), qty: z.number().int().min(0).max(99) })).max(200),
  added: z.array(z.object({ productId: z.number().int().positive(), color: z.string().max(MAX_COLOR_LENGTH).nullable(), qty: z.number().int().min(1).max(99) })).max(50),
  payer: z.enum(["shop", "customer"]).optional(),
});

/** What the change of an order's goods, or of who pays its delivery, comes to; shown before anything is saved. */
export async function reviewEditAction(orderId: number, edit: OrderEdit): Promise<EditReviewResult> {
  await assertAdmin();
  const parsed = editSchema.safeParse(edit);
  return parsed.success ? reviewOrderEdit(Number(orderId), parsed.data) : WRONG;
}

/** Saves it as it was shown (`seen` of its review). `notify`: the customer gets an e-mail about it. */
export async function saveEditAction(orderId: number, edit: OrderEdit, answer: ShippingAnswer, seen: string, notify: boolean): Promise<Done> {
  await assertAdmin();
  const parsed = editSchema.safeParse(edit);
  if (!parsed.success) return WRONG;
  const result = await saveOrderEdit(Number(orderId), parsed.data, answer === "keep" ? "keep" : "new", String(seen));
  // Also when it was refused: the page then shows the order as it is now.
  refresh();
  if (!result.ok) return result;
  if (notify === true) after(() => sendOrderChanged(Number(orderId), { merged: [], moved: false, edited: result.goods ? "goods" : "delivery" }));
  return { ok: true };
}

/** „Върнах ги“ and „Доплатено е“: the difference on an order paid by card is settled. */
export async function markSettledAction(orderId: number, side: "refund" | "due", amount: number): Promise<Done> {
  await assertAdmin();
  const result = await markSettled(Number(orderId), side === "refund" ? "refund" : "due", Number(amount));
  refresh();
  return result;
}

/** The day the order is to be sent on; null takes it off. */
export async function setShipDay(orderId: number, day: string | null): Promise<Done> {
  await assertAdmin();
  let shipOn: string | null = null;
  if (day !== null) {
    const checked = checkShipDay(day, sofiaDay());
    if (!checked.ok) return checked;
    shipOn = checked.day;
  }
  const saved = await db
    .update(orders)
    .set({ shipOn })
    .where(and(eq(orders.id, Number(orderId)), inArray(orders.status, ["new", "confirmed"])))
    .returning({ id: orders.id });
  refresh();
  return saved.length ? { ok: true } : { ok: false, error: "Дата се слага само докато поръчката не е изпратена." };
}

/**
 * The shop's own note on an order. `was` is the note the admin had before them: when another admin has written
 * meanwhile, nothing is saved and theirs comes back (`now`), so that it is not lost without anyone seeing it.
 */
export async function saveAdminNote(orderId: number, was: string, text: string): Promise<{ ok: true } | { ok: false; error: string; now?: string }> {
  await assertAdmin();
  const note = String(text).replace(/\r\n/g, "\n").trim();
  if (note.length > MAX_ADMIN_NOTE) return { ok: false, error: `Бележката е твърде дълга: до ${MAX_ADMIN_NOTE} знака.` };
  const before = String(was);
  const mine = and(eq(orders.id, Number(orderId)), ne(orders.status, "merged"));
  const saved = await db
    .update(orders)
    .set({ adminNote: note || null })
    .where(and(mine, before ? eq(orders.adminNote, before) : isNull(orders.adminNote)))
    .returning({ id: orders.id });
  if (!saved.length) {
    const [row] = await db.select({ note: orders.adminNote }).from(orders).where(mine).limit(1);
    if (!row) return { ok: false, error: "Поръчката вече е друга. Обнови страницата." };
    const now = row.note ?? "";
    return { ok: false, now, error: now ? `Друг админ току-що я промени на: „${now}“. Ако запазиш, остава твоята.` : "Друг админ току-що я изтри. Ако запазиш, остава твоята." };
  }
  refresh();
  return { ok: true };
}
