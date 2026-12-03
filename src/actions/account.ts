"use server";

import { after } from "next/server";
import { notifyAdmins } from "@/lib/push";
import bcrypt from "bcryptjs";
import { and, eq } from "drizzle-orm";
import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { orderItems, orders, users } from "@/db/schema";
import { createSession, getSession, tooManyAttempts } from "@/lib/auth";
import { changeOrderStatus } from "@/lib/order-status";
import { savedOffice } from "@/lib/courier-offices";
import { isCourierId } from "@/lib/couriers";
import { CATALOG_TAG, getLiveCards, type ProductCardData } from "@/lib/queries";
import { DELIVERY_METHODS } from "@/lib/site";
import { colorChoices, lineName, matchColor } from "@/lib/product-colors";

export type AccountFormState = { ok?: boolean; error?: string; fieldErrors?: Record<string, string> } | undefined;

function firstErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) fieldErrors[String(issue.path[0] ?? "form")] ??= issue.message;
  return fieldErrors;
}

const deliverySchema = z
  .object({
    delivery: z.enum(DELIVERY_METHODS.map((d) => d.id) as [string, ...string[]], { message: "Избери начин на доставка." }),
    courier: z.string().trim().max(20).optional(),
    officeCode: z.string().trim().max(40).optional(),
    city: z.string().trim().max(80),
    address: z.string().trim().max(200),
  })
  .superRefine((d, ctx) => {
    if (d.delivery === "store") return;
    if (d.city.length < 2) ctx.addIssue({ code: "custom", path: ["city"], message: "Въведи населено място." });
    if (!isCourierId(d.courier)) ctx.addIssue({ code: "custom", path: ["courier"], message: "Избери куриер." });
    if (d.delivery === "office" || d.delivery === "box") {
      if (!d.officeCode) {
        ctx.addIssue({ code: "custom", path: ["office"], message: d.delivery === "box" ? "Избери автомат." : "Избери офис на куриер." });
      }
    } else if (d.delivery === "address") {
      if (d.address.length < 3) {
        ctx.addIssue({ code: "custom", path: ["address"], message: "Въведи точен адрес (улица, номер)." });
      }
    }
  });

export async function saveDeliveryPrefs(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const session = await getSession();
  if (!session) return { error: "Сесията ти е изтекла. Влез отново." };

  const parsed = deliverySchema.safeParse({
    delivery: String(formData.get("delivery") ?? ""),
    courier: String(formData.get("courier") ?? ""),
    officeCode: String(formData.get("officeCode") ?? ""),
    city: String(formData.get("city") ?? ""),
    address: String(formData.get("address") ?? ""),
  });
  if (!parsed.success) return { error: "Провери отбелязаните полета.", fieldErrors: firstErrors(parsed.error.issues) };
  const d = parsed.data;

  const isStore = d.delivery === "store";
  // The office's name and address come from our own list, never from the form: the form only says which one.
  const office = savedOffice(d.delivery, d.courier ?? null, d.officeCode ?? null);
  if ((d.delivery === "office" || d.delivery === "box") && !office) {
    return {
      error: "Провери отбелязаните полета.",
      fieldErrors: { office: d.delivery === "box" ? "Избери автомат от списъка." : "Избери офис от списъка." },
    };
  }

  await db
    .update(users)
    .set({
      preferredDelivery: d.delivery,
      // Picking up from the store keeps the courier details for later, in case they switch back.
      ...(isStore
        ? {}
        : {
            preferredCourier: d.courier || null,
            preferredOfficeCode: office?.code ?? null,
            preferredOfficeName: office?.name ?? null,
            city: office?.city ?? d.city,
            address: office?.address ?? d.address,
          }),
    })
    .where(eq(users.id, session.uid));
  refresh();
  return { ok: true };
}

const profileSchema = z.object({
  name: z.string().trim().min(2, "Въведи име и фамилия.").max(80),
  phone: z
    .string()
    .trim()
    .regex(/^(\+?[0-9 ]{8,15})?$/, "Въведи валиден телефон."),
});

export async function saveProfile(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const session = await getSession();
  if (!session) return { error: "Сесията ти е изтекла. Влез отново." };

  const parsed = profileSchema.safeParse({ name: formData.get("name") ?? "", phone: formData.get("phone") ?? "" });
  if (!parsed.success) return { error: "Провери отбелязаните полета.", fieldErrors: firstErrors(parsed.error.issues) };

  await db
    .update(users)
    .set({ name: parsed.data.name, phone: parsed.data.phone || null })
    .where(eq(users.id, session.uid));
  // The greeting reads the name from the session cookie, so re-issue it.
  await createSession({ ...session, name: parsed.data.name });
  refresh();
  return { ok: true };
}

const passwordSchema = z
  .object({
    current: z.string(),
    next: z.string().min(8, "Новата парола трябва да е поне 8 символа.").max(100),
    confirm: z.string(),
  })
  .refine((d) => d.next === d.confirm, { path: ["confirm"], message: "Паролите не съвпадат." });

export async function changePassword(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const session = await getSession();
  if (!session) return { error: "Сесията ти е изтекла. Влез отново." };
  if (tooManyAttempts(`password:${session.uid}`, 5)) {
    return { error: "Твърде много опити. Опитай отново след няколко минути." };
  }

  const parsed = passwordSchema.safeParse({
    current: String(formData.get("current") ?? ""),
    next: String(formData.get("next") ?? ""),
    confirm: String(formData.get("confirm") ?? ""),
  });
  if (!parsed.success) return { error: "Провери отбелязаните полета.", fieldErrors: firstErrors(parsed.error.issues) };

  const [user] = await db.select().from(users).where(eq(users.id, session.uid)).limit(1);
  // An account made with Google or Apple has no password yet, so there is nothing to confirm.
  if (!user || (user.passwordHash && !(await bcrypt.compare(parsed.data.current, user.passwordHash)))) {
    return { error: "Текущата парола е грешна.", fieldErrors: { current: "Грешна парола." } };
  }

  await db
    .update(users)
    .set({ passwordHash: await bcrypt.hash(parsed.data.next, 10) })
    .where(eq(users.id, session.uid));
  refresh();
  return { ok: true };
}

export type ReorderResult =
  | { ok: true; items: (ProductCardData & { qty: number; chosenColor: string | null })[]; missing: string[]; reduced: string[] }
  | { ok: false; error: string };

/** Looks up a past order's products at today's prices and stock; the client then adds them to the cart. */
export async function reorder(orderId: number): Promise<ReorderResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Влез в профила си, за да поръчаш отново." };

  const [order] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, session.uid)))
    .limit(1);
  if (!order) return { ok: false, error: "Поръчката не е намерена." };

  const lines = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
  const live = await getLiveCards(lines.flatMap((l) => (l.productId == null ? [] : [l.productId])));
  const byId = new Map(live.map((p) => [p.id, p]));

  const items: (ProductCardData & { qty: number; chosenColor: string | null })[] = [];
  const missing: string[] = [];
  const reduced: string[] = [];
  for (const l of lines) {
    const p = l.productId == null ? undefined : byId.get(l.productId);
    // A colour the product is no longer sold in cannot be ordered again.
    const chosenColor = p?.colors?.length ? matchColor(p.colors, l.color) : null;
    // With colours, what counts is how many are left of that colour.
    const left = !p ? 0 : p.colors?.length ? (colorChoices(p).find((c) => c.name === chosenColor)?.stock ?? 0) : p.stock;
    if (!p || left <= 0) {
      missing.push(lineName(l.name, l.color));
      continue;
    }
    const qty = Math.min(l.qty, left);
    if (qty < l.qty) reduced.push(p.name);
    items.push({ ...p, qty, chosenColor });
  }
  return { ok: true, items, missing, reduced };
}

export type CancelOrderResult = { ok: boolean; error?: string };

/** Allows a customer to cancel an unfulfilled order (new or confirmed) directly from their profile. */
export async function cancelOrder(orderId: number): Promise<CancelOrderResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Сесията ти е изтекла. Влез отново." };

  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, session.uid)))
    .limit(1);

  if (!order) return { ok: false, error: "Поръчката не е намерена." };

  if (order.status === "cancelled") {
    return { ok: false, error: "Поръчката вече е отказана." };
  }

  if (order.status !== "new" && order.status !== "confirmed") {
    return {
      ok: false,
      error: "Поръчката вече се подготвя за изпращане или е изпратена и не може да бъде отказана от тук. Моля, свържи се с нас за съдействие.",
    };
  }

  const cancelDateStr = new Intl.DateTimeFormat("bg-BG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Sofia",
  }).format(new Date());

  const cancellationNote = `[Отказана от клиента на ${cancelDateStr}]`;

  // Only while still open: the shop may be changing it at the same moment. Stock and used points come back.
  const result = await changeOrderStatus(order.id, "cancelled", { allowedFrom: ["new", "confirmed"], note: cancellationNote });
  if (result !== "changed") return { ok: false, error: "Статусът на поръчката току-що се промени. Обнови страницата." };
  after(() => notifyAdmins("cancel", { title: "Клиент отказа поръчка", body: `${order.number} · ${order.name}`, url: `/admin/porachki/${order.id}`, tag: `admin-order-${order.id}` }));

  updateTag(CATALOG_TAG);
  refresh();
  return { ok: true };
}
