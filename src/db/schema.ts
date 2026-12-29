import { relations, sql } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const createdAt = () =>
  integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`);

export const categories = sqliteTable(
  "categories",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    description: text("description"),
    parentId: integer("parent_id"),
    /** Tile colour key from the design palette (butter, mint, sky, ...). */
    tone: text("tone").notNull().default("butter"),
    /** lucide icon name used in menus. */
    icon: text("icon").notNull().default("ShoppingBasket"),
    sort: integer("sort").notNull().default(0),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    /**
     * The picture on the category's home-page tile: a key of TILE_PRESETS, "auto" (its own newest products),
     * or the address of a picture the admin uploaded. Null counts as "auto".
     */
    tile: text("tile"),
  },
  (t) => [index("categories_parent_idx").on(t.parentId)],
);

/**
 * Addresses a category used to have. Renaming a category changes its slug; the old one is kept here so
 * links shared earlier still lead to it.
 */
export const categoryRedirects = sqliteTable("category_redirects", {
  slug: text("slug").primaryKey(),
  categoryId: integer("category_id")
    .notNull()
    .references(() => categories.id, { onDelete: "cascade" }),
});

export const brands = sqliteTable("brands", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  country: text("country"),
});

export const products = sqliteTable(
  "products",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    slug: text("slug").notNull().unique(),
    sku: text("sku").notNull().unique(),
    name: text("name").notNull(),
    /**
     * What search engines and Google Shopping call the product, when its name in the shop does not say what it is
     * („Превърнете детската стая в магично звездно небе“). Null = made from the name (`productTitle` in lib/seo.ts).
     * The name itself stays as in the Facebook group, because posts are matched to products by it.
     */
    seoName: text("seo_name"),
    /** The barcode's number (GTIN/EAN), when the admin typed it. Google Shopping matches products by it. */
    gtin: text("gtin"),
    description: text("description").notNull().default(""),
    /** Lower-cased name + brand + sku. SQLite LIKE is not case-insensitive for Cyrillic. */
    searchText: text("search_text").notNull().default(""),
    categoryId: integer("category_id")
      .notNull()
      .references(() => categories.id),
    brandId: integer("brand_id").references(() => brands.id),
    /** All money is stored in euro cents. */
    price: integer("price").notNull(),
    oldPrice: integer("old_price"),
    bulkMinQty: integer("bulk_min_qty"),
    bulkPrice: integer("bulk_price"),
    unit: text("unit").notNull().default(""),
    /** Uploaded photo; when empty the illustrated pack is rendered instead. */
    image: text("image"),
    /** The product's other photos, in the order they are shown after `image`. Seen on the product's own page only. */
    images: text("images", { mode: "json" }).$type<string[]>().notNull().default([]),
    pack: text("pack").notNull().default("box"),
    color: text("color").notNull().default("#1F5C3F"),
    /** Colours the product is sold in, by name; when there are any the customer picks one. Empty = no choice. */
    colorOptions: text("color_options", { mode: "json" }).$type<string[]>().notNull().default([]),
    /** Not used: the count the shop kept until 2026-12-14, with stale numbers. The count now is `onHand` and `colorOnHand`. */
    colorStock: text("color_stock", { mode: "json" }).$type<number[]>().notNull().default([]),
    /**
     * A colour's (or size's) own regular price in cents, in the order of `colorOptions`; null, or no entry,
     * means it costs what the product does (see `ownColorPrice` in lib/product-colors.ts).
     */
    colorPrices: text("color_prices", { mode: "json" }).$type<(number | null)[]>().notNull().default([]),
    /** How long delivery takes when it is longer than usual ("7–10 работни дни"), e.g. goods ordered in for the customer. Null = the usual. */
    deliveryTime: text("delivery_time"),
    /**
     * What the customer is told about getting it (see lib/availability.ts): sent at once, ordered in
     * with the delivery time above, or on its way to the shop. Information only: whether it can be ordered is said by
     * `active` and the count in `onHand`.
     */
    availability: text("availability", { enum: ["available", "delivery", "expected"] }).notNull().default("available"),
    /**
     * The courier (a CourierId) this product ships free with; null = delivery at the usual prices. An order
     * that holds such a product pays no delivery with that courier (see lib/free-delivery.ts).
     */
    freeDelivery: text("free_delivery"),
    /** Whether that free delivery also covers a street address; without it, an office or a locker only. */
    freeDeliveryAddress: integer("free_delivery_address", { mode: "boolean" }).notNull().default(false),
    /** How many times the product's page was opened by visitors (admins and bots are not counted). Shown to admins only. */
    views: integer("views").notNull().default(0),
    origin: text("origin"),
    /** Not used, like `colorStock`. */
    stock: integer("stock").notNull().default(100),
    /**
     * Pieces the site may still sell (lib/on-hand.ts); null = not counted, sold without a limit; 0 = "Изчерпано".
     * Orders from the site take from it (lib/stock.ts). The Facebook group and its bot neither read it nor change it.
     */
    onHand: integer("on_hand"),
    /** The same for each of `colorOptions`, in their order; null, or no entry, = not counted. `onHand` stays null then. */
    colorOnHand: text("color_on_hand", { mode: "json" }).$type<(number | null)[]>().notNull().default([]),
    isNew: integer("is_new", { mode: "boolean" }).notNull().default(false),
    isFeatured: integer("is_featured", { mode: "boolean" }).notNull().default(false),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    /**
     * Place in the shop's own order, set when the admin arranges products by hand; smaller comes first.
     * Null means "by date": the product then counts as minus its creation time, so the newest come first
     * and ahead of anything arranged earlier.
     */
    rank: integer("rank"),
    createdAt: createdAt(),
  },
  (t) => [
    index("products_category_idx").on(t.categoryId),
    index("products_brand_idx").on(t.brandId),
  ],
);

export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  email: text("email").notNull().unique(),
  /** Empty for an account made by signing in with Google or Apple that has not set a password yet. */
  passwordHash: text("password_hash").notNull(),
  /** The person's permanent id at Google / Apple once they have signed in that way. */
  googleSub: text("google_sub").unique(),
  appleSub: text("apple_sub").unique(),
  name: text("name").notNull(),
  phone: text("phone"),
  /** Saved delivery preference (a DELIVERY_METHODS id) used to prefill checkout. */
  preferredDelivery: text("preferred_delivery"),
  preferredCourier: text("preferred_courier"),
  preferredOfficeCode: text("preferred_office_code"),
  preferredOfficeName: text("preferred_office_name"),
  city: text("city"),
  address: text("address"),
  role: text("role", { enum: ["customer", "admin"] }).notNull().default("customer"),
  createdAt: createdAt(),
});

/**
 * A phone or browser that agreed to receive notifications (Web Push). One row per device: `endpoint` is the
 * address the push service gave it, `p256dh` and `auth` encrypt what is sent there.
 */
export const pushSubscriptions = sqliteTable(
  "push_subscriptions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    /** The account signed in on the device, when there is one: it then hears about all of that account's orders. */
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    /** A random value kept in the device's `push_device` cookie, so an order placed without an account finds its device. */
    token: text("token").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("push_subscriptions_user_idx").on(t.userId), index("push_subscriptions_token_idx").on(t.token)],
);

/**
 * A conversation between a visitor and the shop in the live chat. A signed-in customer's thread belongs to
 * the account; a guest's is found again through the `chat_id` cookie that holds `token`.
 */
export const chatThreads = sqliteTable(
  "chat_threads",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    token: text("token").notNull().unique(),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    /** What a guest called themselves; an account's name is read from the account. */
    name: text("name"),
    /** The device the customer writes from, told when the shop answers (if it has notifications on). */
    pushSubscriptionId: integer("push_subscription_id").references(() => pushSubscriptions.id, { onDelete: "set null" }),
    /** Messages the shop has not opened yet; shown as the admin's badge. */
    adminUnread: integer("admin_unread").notNull().default(0),
    /** Answers the customer has not seen yet; shown as a dot on the chat button. */
    customerUnread: integer("customer_unread").notNull().default(0),
    lastBody: text("last_body"),
    lastFrom: text("last_from", { enum: ["customer", "admin"] }),
    lastMessageAt: integer("last_message_at", { mode: "timestamp" }),
    createdAt: createdAt(),
  },
  (t) => [index("chat_threads_user_idx").on(t.userId), index("chat_threads_last_idx").on(t.lastMessageAt)],
);

export const chatMessages = sqliteTable(
  "chat_messages",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    threadId: integer("thread_id")
      .notNull()
      .references(() => chatThreads.id, { onDelete: "cascade" }),
    sender: text("sender", { enum: ["customer", "admin"] }).notNull(),
    body: text("body").notNull(),
    /** A product the shop suggests with this message; the chat shows it as a card. */
    productId: integer("product_id").references(() => products.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("chat_messages_thread_idx").on(t.threadId)],
);

export const ORDER_STATUSES = ["new", "confirmed", "shipped", "delivered", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const orders = sqliteTable(
  "orders",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    number: text("number").notNull().unique(),
    userId: integer("user_id").references(() => users.id),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    email: text("email").notNull(),
    delivery: text("delivery").notNull(),
    courier: text("courier"),
    officeCode: text("office_code"),
    officeName: text("office_name"),
    city: text("city").notNull(),
    address: text("address").notNull(),
    /** The customer's own note, and after it what the shop did with the order. The e-mails to the customer show it. */
    note: text("note"),
    /** What the admins write for themselves. Never shown to the customer: not on the order's page, in an e-mail or on a waybill. */
    adminNote: text("admin_note"),
    /** The day agreed with the customer for sending the order ("2026-12-31", a day in Bulgaria); null = as soon as it can (lib/ship-day.ts). */
    shipOn: text("ship_on"),
    payment: text("payment").notNull().default("cod"),
    subtotal: integer("subtotal").notNull(),
    shipping: integer("shipping").notNull(),
    total: integer("total").notNull(),
    /** Cents taken off with loyalty points; total = subtotal + shipping - discount. */
    discount: integer("discount").notNull().default(0),
    /**
     * Card orders whose delivery was changed by the shop to a dearer one the customer agreed to pay: the part of
     * `shipping` (and so of `total`) not paid by card, which the courier collects. What was paid = total - this.
     */
    dueOnDelivery: integer("due_on_delivery").notNull().default(0),
    /**
     * Card orders whose goods were changed by the shop to a smaller sum than was paid: what the customer is to get back.
     * Nothing goes back by itself. What was paid = total - `dueOnDelivery` + this; one of the two is always 0.
     */
    refundDue: integer("refund_due").notNull().default(0),
    /**
     * The part of those two that does not come from a dearer delivery: changed goods, or a delivery the shop took on after
     * it was paid; above (+) or below (-) what was paid by card (lib/order-money.ts).
     */
    goodsDue: integer("goods_due").notNull().default(0),
    /**
     * The admin decided that the shop pays the delivery of this order: `shipping` stays 0 whatever changes later. Not set
     * for an order whose delivery is free by the shop's own rules.
     */
    shopPaysShipping: integer("shop_pays_shipping", { mode: "boolean" }).notNull().default(false),
    pointsUsed: integer("points_used").notNull().default(0),
    /** One of ORDER_STATUSES, or "merged": the order became part of another one (`mergedIntoId`) and is shown nowhere by itself. */
    status: text("status", { enum: [...ORDER_STATUSES, "merged"] }).notNull().default("new"),
    /**
     * The order this one was put into, to travel in one parcel (lib/order-changes.ts). Its goods and sums are counted
     * there; this row keeps its number, its own sums and its card payment, for a refund and for taking it apart again.
     */
    mergedIntoId: integer("merged_into_id"),
    trackingNumber: text("tracking_number"),
    waybillUrl: text("waybill_url"),
    /** The courier's own short status for the shipment, e.g. "Пристигнала в офис". */
    shipmentStatus: text("shipment_status"),
    /** The shipment's tracking history as JSON (see TrackingEvent in lib/econt.ts). */
    trackingEvents: text("tracking_events"),
    /** When the courier was last asked about this shipment. */
    trackedAt: integer("tracked_at", { mode: "timestamp" }),
    /** What the courier charges the shop for the shipment, in cents (shown to the admin only). */
    shippingCost: integer("shipping_cost"),
    /** "site" for checkout orders, "facebook" for orders made in the admin from a Facebook comment. */
    source: text("source").notNull().default("site"),
    /** The device the order was placed from (or that asked to follow it), told when the status changes. */
    pushSubscriptionId: integer("push_subscription_id").references(() => pushSubscriptions.id, { onDelete: "set null" }),
    /** Card orders: the Stripe Checkout session last opened for paying it. */
    stripeSessionId: text("stripe_session_id"),
    /** Card orders: the Stripe payment, for refunds and the link to the Stripe dashboard. */
    stripePaymentIntent: text("stripe_payment_intent"),
    /** When the card payment came through; null while unpaid (and for cash on delivery). */
    paidAt: integer("paid_at", { mode: "timestamp" }),
    /** When a card payment was refunded in full, e.g. after the order was cancelled. */
    refundedAt: integer("refunded_at", { mode: "timestamp" }),
    /**
     * Only when the customer allowed advertising cookies: what Meta's Conversions API needs to match the purchase
     * to its ad (JSON of AdSignals in lib/meta-capi.ts). Kept so a card order can be reported once it is paid.
     */
    adConsent: text("ad_consent"),
    /**
     * An order gathered from the Facebook group: the person's name there (lower-cased, see fbContactKey) and
     * Facebook's number of their profile when the extension read it. Everything one person asks for under
     * the posts goes into their one open order (lib/fb-orders.ts).
     */
    fbName: text("fb_name"),
    fbUserId: text("fb_user_id"),
    /** When the admin marked the goods as waiting in the shop ("Готова за взимане"). Such an order takes no more items. */
    readyAt: integer("ready_at", { mode: "timestamp" }),
    /**
     * Name, Facebook name and city spelled one way for the admin search, whatever alphabet they came in
     * (lib/name-key.ts). Left empty on insert; a trigger empties it again when one of them changes, and
     * fillOrderSearchKeys (db/order-search.ts) fills it before each search.
     */
    searchKey: text("search_key"),
    /** The weekly letter (letters.id) whose link the customer had opened in the days before ordering (lib/letters.ts). */
    letterId: integer("letter_id"),
    createdAt: createdAt(),
  },
  (t) => [index("orders_letter_idx").on(t.letterId), index("orders_user_idx").on(t.userId), index("orders_fb_name_idx").on(t.fbName), index("orders_intent_idx").on(t.stripePaymentIntent), index("orders_merged_idx").on(t.mergedIntoId), index("orders_ship_on_idx").on(t.shipOn)],
);

export const orderItems = sqliteTable(
  "order_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: integer("product_id"),
    name: text("name").notNull(),
    sku: text("sku").notNull(),
    price: integer("price").notNull(),
    qty: integer("qty").notNull(),
    /** The colour the customer chose, for a product sold in several. */
    color: text("color"),
    /** The product's longer delivery time, as it was when ordered. */
    deliveryTime: text("delivery_time"),
    /**
     * The Facebook group post the line was ordered under: the order links to it, and a post without a product
     * from the site keeps its open lines' name and price in step with what the admin types for it.
     */
    fbPostId: integer("fb_post_id").references(() => fbPosts.id, { onDelete: "set null" }),
    /**
     * For an order from the Facebook group: the goods of the line are in the shop since `arrivedAt` (lib/fb-supply.ts).
     * `supplierOrderId` is not used any more (see supplierOrders).
     */
    supplierOrderId: integer("supplier_order_id").references(() => supplierOrders.id, { onDelete: "set null" }),
    arrivedAt: integer("arrived_at", { mode: "timestamp" }),
    /**
     * When a message telling the customer that this product is in the shop was queued for their Facebook chat
     * ("Готова за взимане", or "Пиши на всички" on the product's post). Whether it went out is on fbMessages.
     */
    notifiedAt: integer("notified_at", { mode: "timestamp" }),
    /** The order the line came with, when that order was put into this one (see orders.mergedIntoId). */
    mergedFromId: integer("merged_from_id"),
    /**
     * How many of the line's pieces were taken from the site's count (products.onHand) and go back to it when the
     * order is cancelled. 0 = a line from the site whose product was not counted, or given back already; null = a line
     * from the Facebook group, which never touches the count. It travels with the line when orders are combined or split.
     */
    stockTaken: integer("stock_taken"),
  },
  (t) => [index("order_items_order_idx").on(t.orderId), index("order_items_supplier_idx").on(t.supplierOrderId)],
);

/**
 * What happened with an order that waits for its card payment, for the admin (lib/unpaid-story.ts): whether the e-mail
 * asking the customer to finish it went out, and when the customer opened the order's page ("visit": by itself, from
 * the link in that e-mail, or back from Stripe's page), opened the panel for paying by card there ("pay_open") or had
 * it not load ("pay_failed"). These are deleted after 90 days.
 * "stock_short" is about any order from the site: it was cancelled and opened again, and not all of its goods were
 * still on the site's count (lib/stock.ts).
 * "cancelled" and "sent" are about any order: the day it was cancelled, and that it had been on its way to the customer
 * or with them. They decide whether and when a cancelled order is deleted (lib/cancelled-orders.ts).
 * "called": an admin pressed the customer's phone number to call them (components/admin/CallButton.tsx).
 */
export const ORDER_EVENT_TYPES = ["mail_sent", "mail_failed", "visit", "visit_mail", "visit_stripe", "pay_open", "pay_failed", "stock_short", "cancelled", "sent", "called"] as const;
export const orderEvents = sqliteTable(
  "order_events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    type: text("type", { enum: ORDER_EVENT_TYPES }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("order_events_order_idx").on(t.orderId)],
);

/**
 * Not used since December 2026: the admins follow what is ordered from the supplier themselves. The table (and
 * `orderItems.supplierOrderId`) stays with what was written in it.
 */
export const supplierOrders = sqliteTable("supplier_orders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  productId: integer("product_id").references(() => products.id, { onDelete: "set null" }),
  fbPostId: integer("fb_post_id").references(() => fbPosts.id, { onDelete: "set null" }),
  /** What the order lines call it, kept for when the product or post is gone. */
  name: text("name").notNull(),
  color: text("color"),
  qty: integer("qty").notNull(),
  received: integer("received"),
  arrivedAt: integer("arrived_at", { mode: "timestamp" }),
  createdAt: createdAt(),
});
export type SupplierOrder = typeof supplierOrders.$inferSelect;

export const categoriesRelations = relations(categories, ({ one, many }) => ({
  parent: one(categories, {
    fields: [categories.parentId],
    references: [categories.id],
    relationName: "tree",
  }),
  children: many(categories, { relationName: "tree" }),
  products: many(products),
}));

export const productsRelations = relations(products, ({ one }) => ({
  category: one(categories, { fields: [products.categoryId], references: [categories.id] }),
  brand: one(brands, { fields: [products.brandId], references: [brands.id] }),
}));

export const brandsRelations = relations(brands, ({ many }) => ({ products: many(products) }));

export const ordersRelations = relations(orders, ({ many, one }) => ({
  items: many(orderItems),
  user: one(users, { fields: [orders.userId], references: [users.id] }),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
  product: one(products, { fields: [orderItems.productId], references: [products.id] }),
}));

/**
 * Customers the shop marked as "некоректен" (did not collect a parcel). Kept by e-mail and phone rather than
 * by account, so a later order is recognised even when it is placed as a guest.
 */
export const flaggedContacts = sqliteTable(
  "flagged_contacts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** The registered account this was marked on, when there is one. */
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    /** Lower-cased. */
    email: text("email"),
    /** Normalised with normalizePhone (digits only, national format). */
    phone: text("phone"),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [index("flagged_contacts_email_idx").on(t.email), index("flagged_contacts_phone_idx").on(t.phone)],
);

/** One Facebook group post with the product it offers. Its comments become fbClaims. */
export const fbPosts = sqliteTable("fb_posts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  productId: integer("product_id").references(() => products.id, { onDelete: "set null" }),
  /** Product name at import time, so the post still reads right if the product is later deleted. */
  productName: text("product_name").notNull(),
  /** Price in cents for a product typed in by hand (productId is then null). */
  price: integer("price"),
  /**
   * The variants of a product typed in by hand ("Цветно", "Универсален"), which a comment chooses from the way
   * it chooses a shop product's colour or size; empty for one kind only.
   */
  options: text("options", { mode: "json" }).$type<string[]>().notNull().default([]),
  /** Each variant's own price in cents, in the order of `options`; null where it costs `price`. */
  optionPrices: text("option_prices", { mode: "json" }).$type<(number | null)[]>().notNull().default([]),
  url: text("url"),
  /** Facebook's own number of the post, set when the browser extension reads it; one row per post. */
  fbId: text("fb_id").unique(),
  /** The beginning of the post's own text, as the extension read it. */
  text: text("text"),
  /** When the extension last read the comments. */
  syncedAt: integer("synced_at", { mode: "timestamp" }),
  /** Set when the admin stops collecting from the post; "collect from all" then leaves it out. */
  closedAt: integer("closed_at", { mode: "timestamp" }),
  /**
   * About when the post was published on Facebook, worked out from the date it shows ("16 ч", "3 д") the first
   * time the script met it. Posts from before the day collecting starts (lib/fb-orders.ts, `since`) are left out.
   */
  postedAt: integer("posted_at", { mode: "timestamp" }),
  createdAt: createdAt(),
});

/**
 * The last contact and delivery details used for a Facebook name, so the next order from the same person
 * is filled in the same way. Keyed by the lower-cased name as it appears on Facebook.
 */
export const fbContacts = sqliteTable("fb_contacts", {
  key: text("key").primaryKey(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  email: text("email").notNull().default(""),
  delivery: text("delivery").notNull(),
  courier: text("courier"),
  officeCode: text("office_code"),
  city: text("city").notNull().default(""),
  address: text("address").notNull().default(""),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
});

export const FB_CLAIM_STATUSES = ["pending", "ordered", "rejected"] as const;
export type FbClaimStatus = (typeof FB_CLAIM_STATUSES)[number];

/** "1 бр за мен" under a post: who asked and how many, until it is turned into an order or dropped. */
export const fbClaims = sqliteTable(
  "fb_claims",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    postId: integer("post_id")
      .notNull()
      .references(() => fbPosts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    qty: integer("qty").notNull(),
    comment: text("comment").notNull(),
    status: text("status", { enum: FB_CLAIM_STATUSES }).notNull().default("pending"),
    orderId: integer("order_id").references(() => orders.id, { onDelete: "set null" }),
    /** Facebook's own number of the comment (from the extension), so reading a post again adds only new comments. */
    fbCommentId: text("fb_comment_id"),
    /** Facebook's number of the profile that wrote the comment: tells two people with one name apart, and is how the extension finds them to write to. */
    fbUserId: text("fb_user_id"),
    /**
     * Why a comment was left out (status "rejected"): "reply" (an answer under another comment), "author" (the
     * post's own writer), "unclear" (no quantity was found in it: a person should look), "admin" (a person said
     * it is not an order), "word" (it has a word the shop said is never an order: the entry word of a giveaway).
     * Null on rows from before this was kept.
     */
    skipReason: text("skip_reason", { enum: ["reply", "author", "unclear", "admin", "word"] }),
    /** How an ordered claim got into its order: "auto" (by itself when the comment was read) or "hand" (an admin added it). */
    orderedBy: text("ordered_by", { enum: ["auto", "hand"] }),
    /** When the comment got its answer on Facebook: the extension's automatic "Записвам си!" or a reply it found there. */
    repliedAt: integer("replied_at", { mode: "timestamp" }),
    createdAt: createdAt(),
  },
  (t) => [index("fb_claims_post_idx").on(t.postId), uniqueIndex("fb_claims_comment_idx").on(t.postId, t.fbCommentId)],
);

export const FB_MESSAGE_STATUSES = ["pending", "sent", "failed"] as const;
export type FbMessageStatus = (typeof FB_MESSAGE_STATUSES)[number];

/**
 * A message for a customer from the Facebook group ("поръчката ти е в магазина"), waiting for the browser
 * extension to write it in their chat. The site cannot reach Facebook itself; the extension asks for what waits.
 */
export const fbMessages = sqliteTable(
  "fb_messages",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    fbUserId: text("fb_user_id").notNull(),
    /** The person's name on Facebook; the extension checks the chat it opened is theirs before writing. */
    name: text("name").notNull(),
    body: text("body").notNull(),
    status: text("status", { enum: FB_MESSAGE_STATUSES }).notNull().default("pending"),
    /**
     * The admin asked for this message by a button („Пиши на избраните“, „Изпрати съобщение“). One the site made by
     * itself (the order became "Готова за взимане") goes out only while that message is switched on.
     */
    byHand: integer("by_hand", { mode: "boolean" }).notNull().default(false),
    /** Why it was not sent, in the extension's short words ("no-button", "wrong-person", …). */
    error: text("error"),
    sentAt: integer("sent_at", { mode: "timestamp" }),
    createdAt: createdAt(),
  },
  (t) => [index("fb_messages_order_idx").on(t.orderId), index("fb_messages_status_idx").on(t.status)],
);

/**
 * Every step the bot (the browser extension) takes, as it takes it: "opening this person's page", "typing", "sent",
 * or what went wrong. The window „Какво прави ботът сега“ in Админ → От Facebook shows the last ones; only a few
 * hundred are kept. `code` is a short word and `data` fills in its sentence (lib/fb-live-text.ts).
 */
export const fbEvents = sqliteTable("fb_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull(),
  data: text("data", { mode: "json" }).$type<{ name?: string; n?: number; of?: number; detail?: string }>().notNull(),
  /** Milliseconds: the window counts the seconds of a step. */
  at: integer("at").notNull(),
});

/**
 * One time the browser extension went through the group ("auto": by itself, "manual": "Събери от всички постове")
 * or read a single post ("post"), as the extension reported it afterwards. This is what Админ → От Facebook
 * shows as the script's diary, and how it tells whether the script still works.
 */
export const fbRuns = sqliteTable(
  "fb_runs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    kind: text("kind", { enum: ["auto", "manual", "post"] }).notNull(),
    startedAt: integer("started_at", { mode: "timestamp" }).notNull(),
    finishedAt: integer("finished_at", { mode: "timestamp" }).notNull(),
    /** Posts opened, and how many of them could not be read. */
    visited: integer("visited").notNull().default(0),
    failed: integer("failed").notNull().default(0),
    /** New order-like comments found, and how many of them went into orders by themselves. */
    added: integer("added").notNull().default(0),
    ordered: integer("ordered").notNull().default(0),
    /** Automatic answers left under comments. */
    replied: integer("replied").notNull().default(0),
    /** Posts met in the group but left alone because they are from before the day collecting starts. */
    skippedOld: integer("skipped_old").notNull().default(0),
    /** Posts the walk down the group's feed met, and how many of them were not opened: no new comments since the last reading. */
    seen: integer("seen").notNull().default(0),
    unchanged: integer("unchanged").notNull().default(0),
    /** Ended early: "Спри", the tab was closed, or the run got stuck. */
    stopped: integer("stopped", { mode: "boolean" }).notNull().default(false),
    /** What went wrong, in the extension's short words ("stuck", "offline", "no-button", …). */
    problem: text("problem"),
    version: text("version"),
    createdAt: createdAt(),
  },
  (t) => [index("fb_runs_finished_idx").on(t.finishedAt)],
);

/**
 * How many comments Facebook showed under a post of the group when the extension last read it in full, for every
 * post it read (also the ones without a row in fb_posts). A post whose count in the group's feed is still the same
 * has nothing new and is not opened again; one never read, or with another count, is.
 */
export const fbReads = sqliteTable("fb_reads", {
  fbId: text("fb_id").primaryKey(),
  comments: integer("comments").notNull(),
  readAt: integer("read_at", { mode: "timestamp" }).notNull(),
});

/**
 * pending: waits for the browser extension; posting: the extension pressed "Публикуване" and has not said how it
 * ended (never handed out again, so a post cannot go up twice); posted; failed (why in `error`); cancelled by the admin.
 */
export const FB_SHARE_STATUSES = ["pending", "posting", "posted", "failed", "cancelled"] as const;
export type FbShareStatus = (typeof FB_SHARE_STATUSES)[number];

/**
 * A product to go up as a post in the Facebook group: its name, description, price and link (`text`, as the admin
 * left it) with its photo. The browser extension writes the post in the admin's own browser (Meta gives apps no way
 * to post in groups) and reports back. See lib/fb-share.ts.
 */
export const fbShares = sqliteTable(
  "fb_shares",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    /** Queued by itself when the product was created, rather than by the admin's button. */
    auto: integer("auto", { mode: "boolean" }).notNull().default(false),
    status: text("status", { enum: FB_SHARE_STATUSES }).notNull().default("pending"),
    /** Why it did not go up, in the extension's short words ("no-composer", "no-photo", …), maybe with details. */
    error: text("error"),
    /** The post in the group, when the extension found it after publishing. */
    postUrl: text("post_url"),
    startedAt: integer("started_at", { mode: "timestamp" }),
    postedAt: integer("posted_at", { mode: "timestamp" }),
    createdAt: createdAt(),
  },
  (t) => [index("fb_shares_status_idx").on(t.status), index("fb_shares_product_idx").on(t.productId)],
);
export type FbShare = typeof fbShares.$inferSelect;

/**
 * A timed discount. It is live while enabled and startsAt <= now < endsAt, so it switches itself on and off.
 * It covers the products listed in promotionProducts, or a whole category (with its subcategories) when categoryId is set.
 */
export const promotions = sqliteTable("promotions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  /** Whole percent off the regular price, 1–90. */
  percent: integer("percent").notNull(),
  startsAt: integer("starts_at", { mode: "timestamp" }).notNull(),
  endsAt: integer("ends_at", { mode: "timestamp" }).notNull(),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  categoryId: integer("category_id").references(() => categories.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
});

export const promotionProducts = sqliteTable(
  "promotion_products",
  {
    promotionId: integer("promotion_id")
      .notNull()
      .references(() => promotions.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.promotionId, t.productId] }), index("promotion_products_product_idx").on(t.productId)],
);

export const LOYALTY_KINDS = ["earn", "reverse", "redeem", "refund", "adjust"] as const;

/** Every change to a customer's points; the balance is the sum. */
export const loyaltyLedger = sqliteTable(
  "loyalty_ledger",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    orderId: integer("order_id").references(() => orders.id, { onDelete: "set null" }),
    points: integer("points").notNull(),
    kind: text("kind", { enum: LOYALTY_KINDS }).notNull(),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [index("loyalty_user_idx").on(t.userId), index("loyalty_order_idx").on(t.orderId)],
);

export const reviews = sqliteTable(
  "reviews",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    rating: integer("rating").notNull(),
    body: text("body").notNull().default(""),
    hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  },
  (t) => [uniqueIndex("reviews_product_user_idx").on(t.productId, t.userId)],
);

/** Not used since the shop stopped counting its goods (2026-12-14): who had asked to be told when a product is back. */
export const stockAlerts = sqliteTable(
  "stock_alerts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    notifiedAt: integer("notified_at", { mode: "timestamp" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("stock_alerts_product_email_idx").on(t.productId, t.email)],
);

/**
 * A consumer's statement of withdrawal from a contract, sent through the „Откажете се от договора тук“
 * function (ЗЗП чл. 52а). Kept as submitted, with the moment it arrived, as proof for both sides.
 */
export const withdrawals = sqliteTable(
  "withdrawals",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** The order it was matched to by number; null when the number did not match any order. */
    orderId: integer("order_id").references(() => orders.id, { onDelete: "set null" }),
    /** The order number exactly as the customer typed it. */
    orderNumber: text("order_number").notNull(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    /** Which products, when the withdrawal covers only part of the order; empty for the whole order. */
    details: text("details"),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    /** When the confirmation e-mail went out (automatically, or marked by the admin after sending it). */
    confirmedAt: integer("confirmed_at", { mode: "timestamp" }),
    /** When the shop finished handling it (goods back, money refunded). */
    handledAt: integer("handled_at", { mode: "timestamp" }),
    createdAt: createdAt(),
  },
  (t) => [index("withdrawals_order_idx").on(t.orderId)],
);

/**
 * A card payment taken in the physical shop: the customer scans the QR code at the till, types the amount
 * on /plati and pays through Stripe. A row is written only once Stripe confirms the money.
 */
export const storePayments = sqliteTable(
  "store_payments",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** Euro cents. */
    amount: integer("amount").notNull(),
    /** What the customer wrote about the payment (a name, what it is for). */
    note: text("note"),
    stripeSessionId: text("stripe_session_id").notNull().unique(),
    stripePaymentIntent: text("stripe_payment_intent"),
    /** When the shop marked it as seen at the till; until then it counts as an admin notification. */
    seenAt: integer("seen_at", { mode: "timestamp" }),
    createdAt: createdAt(),
  },
  (t) => [index("store_payments_intent_idx").on(t.stripePaymentIntent)],
);

/**
 * A copy of every card payment Stripe knows about (a Stripe "charge"), failed tries included, so the admin
 * reads the whole history with the card, the customer, the fee and the refunds without opening Stripe.
 * Stripe stays the source of truth: lib/stripe-ledger.ts brings the rows up to date.
 */
export const stripePayments = sqliteTable(
  "stripe_payments",
  {
    /**
     * Stripe's charge id (ch_… or py_…). An attempt that never became a charge, as it was not confirmed with the bank,
     * has the id of the event that says so (evt_…), or of the payment itself (pi_…) when it was left halfway.
     */
    id: text("id").primaryKey(),
    /** Joins the row to store_payments or orders. */
    paymentIntent: text("payment_intent"),
    /** When the customer paid (or tried to). */
    created: integer("created", { mode: "timestamp" }).notNull(),
    /** Cents, in `currency`. */
    amount: integer("amount").notNull(),
    amountRefunded: integer("amount_refunded").notNull().default(0),
    /** Stripe's fee and what is left for the shop; null until Stripe has booked the payment. */
    fee: integer("fee"),
    net: integer("net"),
    currency: text("currency").notNull().default("eur"),
    /** succeeded, failed or pending. */
    status: text("status").notNull(),
    disputed: integer("disputed", { mode: "boolean" }).notNull().default(false),
    /** store (QR code at the till), order (an order on the site) or other. */
    kind: text("kind").notNull().default("other"),
    // Kept as columns for the search; everything else is in `data`.
    name: text("name"),
    email: text("email"),
    last4: text("last4"),
    /** The rest of what Stripe says about the payment, as JSON (PaymentDetails in lib/stripe-labels.ts). */
    data: text("data").notNull().default("{}"),
    syncedAt: integer("synced_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  },
  (t) => [index("stripe_payments_created_idx").on(t.created), index("stripe_payments_intent_idx").on(t.paymentIntent)],
);

/**
 * Anonymous visit statistics for the admin (Админ → Посетители): page views, time on page, clicks,
 * cart adds and orders. No cookie or device storage is used: `visitor` is a hash of the day, the IP
 * address and the browser, so it cannot be linked across days or back to a person. Rows are deleted after 90 days.
 */
export const EVENT_TYPES = ["view", "time", "click", "cart_add", "order"] as const;
export const events = sqliteTable(
  "events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** Bulgarian calendar day, "2026-11-13". */
    day: text("day").notNull(),
    /** Hour of that day in Bulgarian time, 0–23. */
    hour: integer("hour").notNull(),
    visitor: text("visitor").notNull(),
    type: text("type", { enum: EVENT_TYPES }).notNull(),
    path: text("path").notNull(),
    /** What kind of page the path is: home, product, category, search, cart, checkout… */
    kind: text("kind").notNull(),
    /** Clicks: "zone · what was clicked". Searches: the query. */
    label: text("label"),
    /** cart_add: the product. */
    productId: integer("product_id"),
    /** time: seconds the page was on screen. order: the order total in cents. */
    value: integer("value"),
    /** First view of a visit: where the visitor came from (a host name or utm_source). */
    source: text("source"),
    device: text("device"),
    createdAt: createdAt(),
  },
  (t) => [index("events_day_idx").on(t.day), index("events_type_day_idx").on(t.type, t.day)],
);

/**
 * The weekly letter with new products and discounts (Админ → Седмично писмо, lib/letters.ts): one row for each Tuesday
 * it went out. The day is unique, so a job that runs twice cannot begin a second one.
 */
export const letters = sqliteTable("letters", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  /** The Tuesday in Bulgaria, "2026-12-29". */
  day: text("day").notNull().unique(),
  subject: text("subject").notNull(),
  /** The subject was typed by the admin, so it stays as it is while the letter goes out. */
  subjectByHand: integer("subject_by_hand", { mode: "boolean" }).notNull().default(false),
  /** The products in it, in their order. Their prices are read again before each portion, so nobody gets an old one. */
  promoIds: text("promo_ids", { mode: "json" }).$type<number[]>().notNull().default([]),
  freshIds: text("fresh_ids", { mode: "json" }).$type<number[]>().notNull().default([]),
  /** Whoever sends now holds the letter until then, so that two jobs at once do not both send. */
  lockedUntil: integer("locked_until", { mode: "timestamp" }),
  /** Why the last portion stopped early, for the admin; null when all is well. */
  problem: text("problem"),
  finishedAt: integer("finished_at", { mode: "timestamp" }),
  createdAt: createdAt(),
});

/**
 * waiting: not sent yet; sending: handed to the mail server, whose answer has not come (when it never comes it stays so
 * and is not tried again: better one letter less than the same one twice); sent; failed: the address was refused;
 * skipped: unsubscribed meanwhile, or the week ended first.
 */
export const LETTER_SEND_STATUSES = ["waiting", "sending", "sent", "failed", "skipped"] as const;
export const letterSends = sqliteTable(
  "letter_sends",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    letterId: integer("letter_id")
      .notNull()
      .references(() => letters.id, { onDelete: "cascade" }),
    /** Whose it is: a keyed hash of the e-mail address (personOf in lib/letters.ts), which cannot be turned back into it. */
    person: text("person").notNull(),
    /** The address itself, only until the letter is sent; a refused one stays a month for the admin to see. */
    email: text("email"),
    /** The secret part of this person's links in this letter: opening a product and unsubscribing. */
    token: text("token").notNull().unique(),
    status: text("status", { enum: LETTER_SEND_STATUSES }).notNull().default("waiting"),
    /** What the mail server said when it refused. */
    error: text("error"),
    sentAt: integer("sent_at", { mode: "timestamp" }),
    /** The last time a link in the letter was opened, and how many times. */
    clickedAt: integer("clicked_at", { mode: "timestamp" }),
    clicks: integer("clicks").notNull().default(0),
    /** When the person unsubscribed from this letter. */
    leftAt: integer("left_at", { mode: "timestamp" }),
  },
  (t) => [uniqueIndex("letter_sends_person_idx").on(t.letterId, t.person), index("letter_sends_status_idx").on(t.letterId, t.status), index("letter_sends_who_idx").on(t.person)],
);

/**
 * Who does not want the weekly letter, for good: a new order does not bring them back. Kept as the same hash as in
 * letterSends, so no address is kept for it.
 */
export const letterOptouts = sqliteTable("letter_optouts", {
  person: text("person").primaryKey(),
  /** Where they said so: in the letter, on the order form, or to the shop, which wrote it down in the admin. */
  source: text("source", { enum: ["letter", "checkout", "admin"] }).notNull(),
  createdAt: createdAt(),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).default(sql`(unixepoch())`),
});

export type Category = typeof categories.$inferSelect;
export type Brand = typeof brands.$inferSelect;
export type Product = typeof products.$inferSelect;
export type User = typeof users.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type OrderItem = typeof orderItems.$inferSelect;
export type Setting = typeof settings.$inferSelect;
export type Withdrawal = typeof withdrawals.$inferSelect;
export type StorePayment = typeof storePayments.$inferSelect;
export type StripePayment = typeof stripePayments.$inferSelect;
export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;
export type ChatThread = typeof chatThreads.$inferSelect;
export type ChatMessage = typeof chatMessages.$inferSelect;
export type FlaggedContact = typeof flaggedContacts.$inferSelect;
export type FbPost = typeof fbPosts.$inferSelect;
export type FbClaim = typeof fbClaims.$inferSelect;
export type FbMessage = typeof fbMessages.$inferSelect;
export type FbRun = typeof fbRuns.$inferSelect;
export type Promotion = typeof promotions.$inferSelect;
export type Review = typeof reviews.$inferSelect;
export type Letter = typeof letters.$inferSelect;
export type LetterSend = typeof letterSends.$inferSelect;
