"use server";

import { and, asc, eq, inArray, isNull, like, ne, sql } from "drizzle-orm";
import { refresh, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { brands, categories, categoryRedirects, chatMessages, ORDER_STATUSES, orderItems, orders, products, type OrderStatus } from "@/db/schema";
import { formatTimestamp } from "@/lib/format";
import { assertAdmin } from "@/lib/auth";
import { isStoredPhoto, removeImage, saveImage, tidyStoredPhoto } from "@/lib/images";
import { queueFbShare } from "@/lib/fb-share";
import { MAX_PHOTOS, PACKS } from "@/lib/listing";
import { CATALOG_TAG } from "@/lib/queries";
import { MAX_ORIGIN_LENGTH, toOrigin } from "@/lib/countries";
import { TONES } from "@/lib/site";
import { nameKey } from "@/lib/suggest";
import { searchTextOf, slugify } from "@/lib/slug";
import { CATEGORY_ICON_NAMES } from "@/lib/icons";
import { isTileImage, TILE_AUTO, TILE_PRESETS } from "@/lib/tile-art";
import { setActiveCouriersConfig } from "@/lib/couriers-server";
import { changeOrderStatus, changeOrdersStatus } from "@/lib/order-status";
import { forgetLastCall } from "@/lib/order-events";
import { COURIERS, isCourierId, type CourierId } from "@/lib/couriers";
import { freeDeliveryCouriers, storeFreeDelivery } from "@/lib/free-delivery";
import { AVAILABILITY, availabilityOf } from "@/lib/availability";
import { cleanColorChoices, matchColor, MAX_DELIVERY_TIME_LENGTH, type ColorChoice } from "@/lib/product-colors";
import { cleanCount, countAfter, countsOf, isSoldOut, MAX_ON_HAND, parseCount, type Counted } from "@/lib/on-hand";
import { whenFree } from "@/lib/stock";

export type AdminFormState = { error?: string; fieldErrors?: Record<string, string> } | undefined;


/** "12,50" or "12.50" euros → cents. Empty → null. */
const money = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === "") return null;
    const n = Number(v.replace(",", "."));
    if (!Number.isFinite(n) || n < 0 || n > 100000) {
      ctx.addIssue({ code: "custom", message: "Невалидна сума." });
      return z.NEVER;
    }
    return Math.round(n * 100);
  });

const optionalInt = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === "") return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 100000) {
      ctx.addIssue({ code: "custom", message: "Въведи цяло число." });
      return z.NEVER;
    }
    return n;
  });

/** A barcode number (EAN-8, UPC, EAN-13, GTIN-14) whose last digit agrees with the others. */
function isGtin(v: string) {
  if (!/^(\d{8}|\d{12,14})$/.test(v)) return false;
  const digits = [...v].map(Number).reverse();
  return digits.reduce((sum, d, i) => sum + d * (i % 2 ? 3 : 1), 0) % 10 === 0;
}

const productSchema = z.object({
  name: z.string().trim().min(2, "Въведи име на продукта.").max(160),
  // Empty = the shop numbers it (see nextSku); editing with it empty keeps the current number.
  sku: z.string().trim().max(40),
  unit: z.string().trim().max(60),
  seoName: z.string().trim().max(120, "Най-много 120 знака."),
  gtin: z
    .string()
    .transform((v) => v.replace(/[\s-]/g, ""))
    .refine((v) => v === "" || isGtin(v), "Числото не е вярно. Провери го с опаковката."),
  description: z.string().trim().max(4000),
  // Either an existing category id, or empty when a new one is typed (see newCategory).
  categoryId: z.string().trim(),
  newCategory: z.string().trim().max(80),
  brandId: z.string().trim(),
  newBrand: z.string().trim().max(80),
  price: money.refine((v) => v !== null && v > 0, "Въведи цена."),
  oldPrice: money,
  bulkMinQty: optionalInt,
  bulkPrice: money,
  // A country from the list, or whatever the admin wrote (see lib/countries.ts).
  origin: z.string().trim().max(MAX_ORIGIN_LENGTH, `Най-много ${MAX_ORIGIN_LENGTH} знака.`).transform(toOrigin),
  pack: z.string().refine((v) => v in PACKS, "Невалидна опаковка."),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Невалиден цвят."),
  deliveryTime: z.string().trim().max(MAX_DELIVERY_TIME_LENGTH, "Най-много 60 знака."),
  // A form without the field (an older page still open) means "sent at once" or, with a time typed, "delivery".
  availability: z.string().refine((v) => v === "" || (AVAILABILITY as readonly string[]).includes(v), "Невалиден статус."),
  // Empty = delivery at the usual prices; otherwise the couriers the product ships free with, comma-separated.
  freeDelivery: z.string().refine((v) => v === "" || v.split(",").every(isCourierId), "Невалиден куриер."),
});

/** The next free article number: one above the highest all-digit one, starting at 1001 like the catalogue. */
async function nextSku() {
  const [row] = await db
    .select({ max: sql<number | null>`max(cast(${products.sku} as integer))` })
    .from(products)
    .where(sql`${products.sku} != '' and ${products.sku} not glob '*[^0-9]*'`);
  let n = Math.max(1000, Number(row?.max ?? 0)) + 1;
  // Step past a number that is somehow already taken (e.g. typed by hand as "01002").
  while ((await db.select({ id: products.id }).from(products).where(eq(products.sku, String(n))).limit(1)).length) n++;
  return String(n);
}

/** The product form's colours with their prices (JSON in a hidden field), tidied; anything unreadable counts as none. */
function readColors(raw: FormDataEntryValue | null) {
  try {
    return cleanColorChoices(JSON.parse(String(raw ?? "[]")));
  } catch {
    return [];
  }
}

/**
 * The site's counts as the product form leaves them: each one is changed by what was typed over the number the form
 * had opened with, so an order placed meanwhile is not lost. A form without the fields leaves them as they are.
 */
function countsFrom(formData: FormData, colours: ColorChoice[], current: Counted | undefined) {
  if (colours.length === 0) {
    const had = current?.colorOptions?.length ? null : (current?.onHand ?? null);
    return { onHand: formData.has("onHand") ? countAfter(had, parseCount(String(formData.get("onHandWas") ?? "")), parseCount(String(formData.get("onHand")))) : had, colorOnHand: [] };
  }
  const had = current ? countsOf(current) : [];
  return {
    onHand: null,
    colorOnHand: colours.map((c) => {
      // Renamed in the form ("Телешко" → "Телешко със сьомга"): it is still the same goods. One added in it is new.
      const name = matchColor(current?.colorOptions, c.count === undefined ? c.name : c.from);
      const count = had.find((h) => h.color !== null && h.color === name)?.count ?? null;
      return c.count === undefined ? count : cleanCount(countAfter(count, c.was ?? null, c.count));
    }),
  };
}

/**
 * Stores one photo from the product form and gives back its address. The photos are sent one by one before the
 * form itself, because one request has room for about 4 MB (see shrink-image.ts); `saveProduct` then gets the addresses.
 */
export async function uploadProductPhoto(formData: FormData): Promise<{ url: string } | { error: string }> {
  await assertAdmin();
  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) return { error: "Няма избрана снимка." };
  try {
    return { url: await saveImage(file) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Неуспешно качване на снимката." };
  }
}

const photoList = z.array(z.object({ url: z.string().max(500), added: z.boolean() })).max(MAX_PHOTOS);

export async function saveProduct(id: number | null, _prev: AdminFormState, formData: FormData): Promise<AdminFormState> {
  await assertAdmin();

  const text = (k: string) => String(formData.get(k) ?? "");
  // Free delivery comes as one ticked box per courier.
  const field = (k: string) => (k === "freeDelivery" ? formData.getAll(k).map(String).join(",") : text(k));
  const parsed = productSchema.safeParse(Object.fromEntries(Object.keys(productSchema.shape).map((k) => [k, field(k)])));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { error: "Провери отбелязаните полета.", fieldErrors };
  }
  const d = parsed.data;

  if (d.oldPrice !== null && d.oldPrice <= d.price!) {
    return { error: "Старата цена трябва да е по-висока от текущата.", fieldErrors: { oldPrice: "Трябва да е над текущата цена." } };
  }
  if ((d.bulkMinQty === null) !== (d.bulkPrice === null)) {
    return { error: "За цена за количество попълни и броя, и цената.", fieldErrors: { bulkPrice: "Попълни двете полета или нито едно." } };
  }
  if (d.bulkPrice !== null && (d.bulkPrice >= d.price! || d.bulkMinQty! < 2)) {
    return { error: "Цената за количество трябва да е под редовната, от поне 2 броя.", fieldErrors: { bulkPrice: "Трябва да е под редовната цена." } };
  }

  const availability = availabilityOf({ availability: d.availability || null, deliveryTime: d.deliveryTime });
  if (d.availability === "delivery" && !d.deliveryTime) {
    return { error: "Напиши срока за доставка.", fieldErrors: { deliveryTime: "Напиши срока, напр. 7 дни." } };
  }

  // The category: an existing one picked from the list, or a new main category typed into the search box.
  let categoryId: number;
  if (d.newCategory) {
    const wanted = d.newCategory.toLocaleLowerCase("bg");
    const roots = await db.select().from(categories).where(isNull(categories.parentId));
    const existing = roots.find((r) => r.name.trim().toLocaleLowerCase("bg") === wanted);
    if (existing) categoryId = existing.id;
    else {
      const [made] = await db
        .insert(categories)
        .values({ name: d.newCategory, slug: await freeCategorySlug(slugify(d.newCategory) || `kategoria-${Date.now()}`), sort: roots.length, tile: TILE_AUTO })
        .returning({ id: categories.id });
      categoryId = made.id;
    }
  } else {
    const n = Number(d.categoryId);
    if (!Number.isInteger(n) || n <= 0) return { error: "Избери категория.", fieldErrors: { categoryId: "Избери категория." } };
    const [category] = await db.select({ id: categories.id }).from(categories).where(eq(categories.id, n)).limit(1);
    if (!category) return { error: "Категорията не съществува.", fieldErrors: { categoryId: "Избери категория." } };
    categoryId = category.id;
  }

  if (!d.sku) {
    const [own] = id ? await db.select({ sku: products.sku }).from(products).where(eq(products.id, id)).limit(1) : [];
    d.sku = own?.sku || (await nextSku());
  }

  const [skuTaken] = await db
    .select({ id: products.id })
    .from(products)
    .where(id ? and(eq(products.sku, d.sku), ne(products.id, id)) : eq(products.sku, d.sku))
    .limit(1);
  if (skuTaken) return { error: "Вече има продукт с този артикулен номер.", fieldErrors: { sku: "Номерът е зает." } };

  // Brand: either an existing one or a new one typed in.
  let brandId: number | null = null;
  let brandName: string | null = null;
  if (d.newBrand) {
    const slug = slugify(d.newBrand) || `brand-${Date.now()}`;
    // Added meanwhile, or typed in other letters („LAVAZZA“): the same brand. Its address may differ from its name.
    const all = await db.select().from(brands);
    const existing = all.find((b) => nameKey(b.name) === nameKey(d.newBrand)) ?? all.find((b) => b.slug === slug);
    const brand = existing ?? (await db.insert(brands).values({ slug, name: d.newBrand, country: d.origin || null }).returning())[0];
    brandId = brand.id;
    brandName = brand.name;
  } else if (d.brandId) {
    const [brand] = await db.select().from(brands).where(eq(brands.id, Number(d.brandId))).limit(1);
    if (brand) {
      brandId = brand.id;
      brandName = brand.name;
    }
  }

  const [current] = id ? await db.select().from(products).where(eq(products.id, id)).limit(1) : [];
  if (id && !current) return { error: "Продуктът не е намерен." };

  // The photos in order, the main one first. The form sends them only when they were changed in it.
  const had = current ? [current.image, ...current.images].filter((u) => u !== null) : [];
  let photos = had;
  if (formData.has("photos")) {
    let sent: z.infer<typeof photoList>;
    try {
      sent = photoList.parse(JSON.parse(text("photos")));
    } catch {
      return { error: `Снимките не можаха да бъдат записани. Продуктът може да има най-много ${MAX_PHOTOS}.` };
    }
    // One that is neither the product's nor just uploaded was removed meanwhile, on another device.
    photos = [...new Set(sent.filter((p) => had.includes(p.url) || (p.added && isStoredPhoto(p.url))).map((p) => p.url))];
  }
  const dropped = had.filter((u) => !photos.includes(u));
  // A photo uploaded before the shop tidied them: saving the product is enough to have it made smaller
  // (and, for a PNG without a see-through background, shown edge to edge).
  const [image = null, ...images] = await Promise.all(photos.map(tidyStoredPhoto));

  const colours = readColors(formData.get("colors"));
  const values = {
    name: d.name,
    sku: d.sku,
    unit: d.unit,
    // A form opened before these two fields existed does not send them.
    seoName: formData.has("seoName") ? d.seoName || null : (current?.seoName ?? null),
    gtin: formData.has("gtin") ? d.gtin || null : (current?.gtin ?? null),
    description: d.description,
    searchText: searchTextOf(d.name, brandName, d.sku, d.unit),
    categoryId,
    brandId,
    price: d.price!,
    oldPrice: d.oldPrice,
    bulkMinQty: d.bulkMinQty,
    bulkPrice: d.bulkPrice,
    availability,
    // Sent at once needs no time; for goods on their way it is when they are expected, if the admin wrote it.
    deliveryTime: availability === "available" ? null : d.deliveryTime || null,
    freeDelivery: storeFreeDelivery(d.freeDelivery.split(",")),
    // A street address only with a courier that delivers to one.
    freeDeliveryAddress: freeDeliveryCouriers(d.freeDelivery).some((c) => COURIERS[c].hasAddress) && formData.get("freeDeliveryAddress") === "on",
    origin: d.origin || null,
    pack: d.pack,
    color: d.color,
    colorOptions: colours.map((c) => c.name),
    // A colour priced like the product has no price of its own.
    colorPrices: colours.map((c) => (c.price && c.price !== d.price ? c.price : null)),
    image,
    images,
    isNew: formData.get("isNew") === "on",
    isFeatured: formData.get("isFeatured") === "on",
    active: formData.get("active") === "on",
  };

  if (id) {
    await whenFree(() =>
      db.transaction(async (tx) => {
        // Read again here: an order may have taken pieces while the photos were being stored.
        const [now] = await tx.select({ onHand: products.onHand, colorOnHand: products.colorOnHand, colorOptions: products.colorOptions }).from(products).where(eq(products.id, id)).limit(1);
        await tx
          .update(products)
          .set({ ...values, ...countsFrom(formData, colours, now) })
          .where(eq(products.id, id));
      }),
    );
  } else {
    const slug = `${slugify(`${d.name} ${brandName ?? ""}`)}-${slugify(d.sku) || Date.now()}`;
    const [created] = await db.insert(products).values({ ...values, ...countsFrom(formData, colours, undefined), slug }).returning({ id: products.id });
    // „Публикувай в групата във Facebook“ on the new-product form: the browser extension puts it up (lib/fb-share.ts).
    if (values.active && formData.get("fbShare") === "on") await queueFbShare(created.id, null, true);
  }

  await Promise.all(dropped.map(removeImage));

  const returnUrl = String(formData.get("returnUrl") ?? "");
  updateTag(CATALOG_TAG);
  redirect(returnUrl && returnUrl.startsWith("/") ? returnUrl : "/admin/produkti");
}

const countInput = z.array(z.object({ color: z.string().max(200).nullable(), was: z.number().int().min(0).nullable(), now: z.number().int().min(0).max(MAX_ON_HAND).nullable() })).min(1).max(50);

export type CountResult = { ok: true; soldOut: boolean; left: { color: string | null; count: number | null }[] } | { ok: false; error: string };

/**
 * „Наличност“ in the products list and on the product's page: how many pieces the site may sell. As in the product
 * form, only the difference from the shown number is applied. Gives back the counts as they are now.
 */
export async function saveCounts(id: number, raw: z.input<typeof countInput>): Promise<CountResult> {
  await assertAdmin();
  const parsed = countInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Напиши цял брой, напр. 20." };
  const result = await whenFree(() =>
    db.transaction(async (tx): Promise<CountResult> => {
      const [p] = await tx.select({ onHand: products.onHand, colorOnHand: products.colorOnHand, colorOptions: products.colorOptions }).from(products).where(eq(products.id, id)).limit(1);
      if (!p) return { ok: false, error: "Продуктът не е намерен." };
      const left = countsOf(p).map(({ color, count }) => {
        const typed = parsed.data.find((r) => r.color === color);
        return { color, count: typed ? countAfter(count, typed.was, typed.now) : count };
      });
      // The list was changed in the product form meanwhile: what was typed belongs to something else.
      if (parsed.data.some((r) => !left.some((l) => l.color === r.color))) return { ok: false, error: "Цветовете или размерите на продукта са сменени. Обнови страницата и опитай пак." };
      const counts = p.colorOptions.length > 0 ? { onHand: null, colorOnHand: left.map((l) => l.count) } : { onHand: left[0].count, colorOnHand: [] };
      await tx.update(products).set(counts).where(eq(products.id, id));
      return { ok: true, left, soldOut: isSoldOut({ ...counts, colorOptions: p.colorOptions }) };
    }),
  );
  if (result.ok) {
    updateTag(CATALOG_TAG);
    refresh();
  }
  return result;
}

export async function deleteProduct(id: number) {
  await assertAdmin();
  await db.update(chatMessages).set({ productId: null }).where(eq(chatMessages.productId, id));
  const [row] = await db.delete(products).where(eq(products.id, id)).returning({ image: products.image, images: products.images });
  if (row) await Promise.all([row.image, ...row.images].map(removeImage));
  updateTag(CATALOG_TAG);
  refresh();
}

export type BulkDeleteState = { ok?: boolean; deleted?: number; error?: string } | undefined;

/** "Изтрий избраните" above the products table: removes every ticked product and its photo. */
export async function deleteProducts(_prev: BulkDeleteState, formData: FormData): Promise<BulkDeleteState> {
  await assertAdmin();
  const ids = [...new Set(formData.getAll("ids").map(Number))].filter((n) => Number.isInteger(n) && n > 0).slice(0, 200);
  if (ids.length === 0) return { error: "Не са избрани продукти." };
  await db.update(chatMessages).set({ productId: null }).where(inArray(chatMessages.productId, ids));
  const rows = await db.delete(products).where(inArray(products.id, ids)).returning({ image: products.image, images: products.images });
  await Promise.all(rows.flatMap((r) => [r.image, ...r.images]).map(removeImage));
  updateTag(CATALOG_TAG);
  refresh();
  return { ok: true, deleted: rows.length };
}

/** A product's place before a change, so the change can be taken back. */
export type ProductRank = { id: number; rank: number | null };

// As many as a list can show once it is scrolled to its end.
const orderIds = z.array(z.number().int().positive()).min(1).max(1000);

/**
 * The admin dragged the products of a listing into a new order. The products swap the places they already
 * hold among themselves, so everything that is not on the page stays where it was. Returns the old places.
 */
export async function saveProductOrder(ids: number[]): Promise<ProductRank[]> {
  await assertAdmin();
  const wanted = [...new Set(orderIds.parse(ids))];
  const rows = await db.select({ id: products.id, rank: products.rank, createdAt: products.createdAt }).from(products).where(inArray(products.id, wanted));
  const known = new Set(rows.map((r) => r.id));
  const order = wanted.filter((id) => known.has(id));
  // A product without a place counts as minus its creation time (see `rank` in the schema).
  const places = rows.map((r) => r.rank ?? -Math.floor(r.createdAt.getTime() / 1000)).sort((a, b) => a - b);
  // Products added together share a creation time; places must differ for the order to hold.
  for (let i = 1; i < places.length; i++) places[i] = Math.max(places[i], places[i - 1] + 1);
  await db.transaction(async (tx) => {
    for (const [i, id] of order.entries()) await tx.update(products).set({ rank: places[i] }).where(eq(products.id, id));
  });
  updateTag(CATALOG_TAG);
  refresh();
  return rows.map((r) => ({ id: r.id, rank: r.rank }));
}

/** Puts products back where they were before `saveProductOrder` or `resetProductOrder`. */
export async function restoreProductOrder(previous: ProductRank[]): Promise<void> {
  await assertAdmin();
  const rows = z.array(z.object({ id: z.number().int().positive(), rank: z.number().int().nullable() })).min(1).max(1000).parse(previous);
  await db.transaction(async (tx) => {
    for (const r of rows) await tx.update(products).set({ rank: r.rank }).where(eq(products.id, r.id));
  });
  updateTag(CATALOG_TAG);
  refresh();
}

/** Drops the hand-made order of these products: they go back to "newest first". Returns the old places. */
export async function resetProductOrder(ids: number[]): Promise<ProductRank[]> {
  await assertAdmin();
  const wanted = orderIds.parse(ids);
  const rows = await db.select({ id: products.id, rank: products.rank }).from(products).where(inArray(products.id, wanted));
  await db.update(products).set({ rank: null }).where(inArray(products.id, wanted));
  updateTag(CATALOG_TAG);
  refresh();
  return rows;
}

export async function toggleProduct(id: number) {
  await assertAdmin();
  await db
    .update(products)
    .set({ active: sql`not ${products.active}` })
    .where(eq(products.id, id));
  updateTag(CATALOG_TAG);
  refresh();
}

export async function setOrderStatus(id: number, formData: FormData) {
  await assertAdmin();
  const status = String(formData.get("status")) as OrderStatus;
  if (!ORDER_STATUSES.includes(status)) throw new Error("Невалиден статус.");

  await changeOrderStatus(id, status);
  updateTag(CATALOG_TAG);
  refresh();
}

/**
 * "Клиентът я взе": an order picked up from the shop is done (status "Доставена", shown as "Взета"). Its goods were
 * all there, so lines of an order from the group still marked otherwise count as in the shop.
 */
export async function setOrderCollected(id: number): Promise<void> {
  await assertAdmin();
  const [order] = await db.select({ delivery: orders.delivery }).from(orders).where(eq(orders.id, id)).limit(1);
  if (!order || order.delivery !== "store") return;
  await db
    .update(orderItems)
    .set({ arrivedAt: new Date() })
    .where(and(eq(orderItems.orderId, id), isNull(orderItems.arrivedAt)));
  await changeOrderStatus(id, "delivered", { allowedFrom: ["new", "confirmed", "shipped"], note: `Взета от магазина на ${formatTimestamp(new Date())}.` });
  refresh();
}

/** The customer's number was pressed by mistake: the last „Звъняно“ goes away. */
export async function undoCall(id: number): Promise<void> {
  await assertAdmin();
  await forgetLastCall(z.number().int().positive().parse(id));
  refresh();
}

export type BulkStatusState = { ok?: boolean; changed?: number; error?: string } | undefined;

/** "Отбележи избраните като изпратени": the same rules as one order at a time, applied to each. */
export async function setOrdersStatus(_prev: BulkStatusState, formData: FormData): Promise<BulkStatusState> {
  await assertAdmin();
  const status = String(formData.get("status")) as OrderStatus;
  if (!ORDER_STATUSES.includes(status)) return { error: "Избери статус." };
  const ids = [...new Set(formData.getAll("ids").map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 500);
  if (ids.length === 0) return { error: "Не са избрани поръчки." };
  const changed = await changeOrdersStatus(ids, status);
  updateTag(CATALOG_TAG);
  refresh();
  return { ok: true, changed };
}

const categorySchema = z.object({
  name: z.string().trim().min(2, "Въведи име.").max(80),
  description: z.string().trim().max(300),
  parent: z.string().trim().max(80),
  tone: z.string().refine((v) => v in TONES, "Невалиден цвят."),
  icon: z.string().refine((v) => CATEGORY_ICON_NAMES.includes(v), "Невалидна икона."),
});

/** `base` if no category has it, otherwise `base-2`, `base-3` and so on. */
async function freeCategorySlug(base: string) {
  const rows = await db.select({ slug: categories.slug }).from(categories).where(like(categories.slug, `${base}%`));
  const taken = new Set(rows.map((c) => c.slug));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

export async function saveCategory(id: number | null, _prev: AdminFormState, formData: FormData): Promise<AdminFormState> {
  await assertAdmin();
  const text = (k: string) => String(formData.get(k) ?? "");
  const parsed = categorySchema.safeParse({
    name: text("name"),
    description: text("description"),
    parent: text("parent"),
    tone: text("tone") || "butter",
    icon: text("icon") || "ShoppingBasket",
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;

  // The parent is typed by name. Empty means a main category; a name nobody has yet becomes a new main category.
  let parentId: number | null = null;
  if (d.parent) {
    const same = (a: string) => a.trim().toLocaleLowerCase("bg") === d.parent.toLocaleLowerCase("bg");
    if (same(d.name)) return { error: "Категорията не може да е родител на себе си." };
    if (id) {
      const [child] = await db.select({ id: categories.id }).from(categories).where(eq(categories.parentId, id)).limit(1);
      if (child) return { error: "Категория с подкатегории не може да стане подкатегория." };
    }
    const roots = await db.select().from(categories).where(isNull(categories.parentId));
    // Only two levels are supported, and a category cannot become its own child.
    const parent = roots.find((r) => same(r.name) && r.id !== id);
    if (parent) parentId = parent.id;
    else {
      const [made] = await db
        .insert(categories)
        .values({ name: d.parent, slug: await freeCategorySlug(slugify(d.parent) || `kategoria-${Date.now()}`), sort: roots.length, tile: TILE_AUTO })
        .returning({ id: categories.id });
      parentId = made.id;
    }
  }

  const [current] = id ? await db.select().from(categories).where(eq(categories.id, id)).limit(1) : [];
  if (id && !current) return { error: "Категорията не съществува." };

  // The picture on the tile: "auto", a ready-made illustration, or an uploaded picture (kept unless a new one comes).
  const choice = text("tile") || TILE_AUTO;
  const upload = formData.get("tileImage");
  const old = current?.tile ?? null;
  let tile: string;
  if (choice === "image") {
    if (upload instanceof File && upload.size > 0) {
      try {
        tile = await saveImage(upload);
      } catch (e) {
        return { error: e instanceof Error ? e.message : "Снимката не можа да се качи." };
      }
    } else if (isTileImage(old)) tile = old;
    else return { error: "Избери снимка за плочката." };
  } else if (choice === TILE_AUTO || choice in TILE_PRESETS) tile = choice;
  else return { error: "Невалидна картинка за плочката." };
  if (isTileImage(old) && old !== tile) await removeImage(old);

  const active = formData.has("active") ? formData.get("active") === "on" : true;
  const values = {
    name: d.name,
    description: d.description || null,
    parentId,
    tone: d.tone,
    icon: d.icon,
    active,
    tile,
  };
  // The address follows the name. A slug that already is the name, or the name with a number, is left alone.
  const wanted = slugify(d.name) || `kategoria-${Date.now()}`;
  const keep = current && (current.slug === wanted || new RegExp(`^${wanted}-\\d+$`).test(current.slug));
  const slug = keep ? current.slug : await freeCategorySlug(wanted);
  if (current) {
    await db.update(categories).set({ ...values, slug }).where(eq(categories.id, current.id));
    // Links to the old address keep working: it now leads here.
    if (slug !== current.slug) {
      await db
        .insert(categoryRedirects)
        .values({ slug: current.slug, categoryId: current.id })
        .onConflictDoUpdate({ target: categoryRedirects.slug, set: { categoryId: current.id } });
    }
  } else {
    // A new category goes last among its neighbours; the arrows in the list move it from there.
    const [last] = await db
      .select({ sort: sql<number>`coalesce(max(${categories.sort}), -1)` })
      .from(categories)
      .where(parentId ? eq(categories.parentId, parentId) : isNull(categories.parentId));
    await db.insert(categories).values({ ...values, slug, sort: Number(last.sort) + 1 });
  }
  // An address in use by a category is no longer an old address of another one.
  await db.delete(categoryRedirects).where(eq(categoryRedirects.slug, slug));

  updateTag(CATALOG_TAG);
  refresh();
  return undefined;
}

/** The icon picker in the list of categories: saves the chosen icon at once. */
export async function setCategoryIcon(id: number, icon: string): Promise<void> {
  await assertAdmin();
  if (!CATEGORY_ICON_NAMES.includes(icon)) throw new Error("Невалидна икона.");
  await db.update(categories).set({ icon }).where(eq(categories.id, id));
  updateTag(CATALOG_TAG);
  refresh();
}

export async function toggleCategoryActive(id: number): Promise<void> {
  await assertAdmin();
  await db
    .update(categories)
    .set({ active: sql`not ${categories.active}` })
    .where(eq(categories.id, id));
  updateTag(CATALOG_TAG);
  refresh();
}

export async function deleteCategory(id: number): Promise<void> {
  await assertAdmin();
  const [[child], [product]] = await Promise.all([
    db.select({ id: categories.id }).from(categories).where(eq(categories.parentId, id)).limit(1),
    db.select({ id: products.id }).from(products).where(eq(products.categoryId, id)).limit(1),
  ]);
  // The UI only offers delete for empty categories; this guards against a forged call.
  if (child || product) throw new Error("Категорията не е празна.");
  await db.delete(categories).where(eq(categories.id, id));
  updateTag(CATALOG_TAG);
  refresh();
}

export async function reorderCategories(orderedIds: number[]): Promise<void> {
  await assertAdmin();
  if (!orderedIds.length) return;
  // The list may leave some out (the header row has no empty categories): those keep the places they have.
  const all = await db.select({ id: categories.id, parentId: categories.parentId }).from(categories).orderBy(asc(categories.sort), asc(categories.id));
  const parentId = all.find((c) => c.id === orderedIds[0])?.parentId ?? null;
  const level = all.filter((c) => c.parentId === parentId).map((c) => c.id);
  const moved = orderedIds.filter((id) => level.includes(id));
  let next = 0;
  const order = level.map((id) => (moved.includes(id) ? moved[next++] : id));
  for (let i = 0; i < order.length; i++) {
    await db.update(categories).set({ sort: i }).where(eq(categories.id, order[i]));
  }
  updateTag(CATALOG_TAG);
  refresh();
}

export async function updateCourierSettings(formData: FormData) {
  await assertAdmin();
  const config: Record<CourierId, boolean> = {
    econt: formData.get("econt") === "on",
    speedy: formData.get("speedy") === "on",
    boxnow: formData.get("boxnow") === "on",
    pigeon: formData.get("pigeon") === "on",
  };
  await setActiveCouriersConfig(config);
  // A product that ships free with a courier stops saying so while that courier is off (see liveFreeDelivery).
  updateTag(CATALOG_TAG);
  refresh();
}
