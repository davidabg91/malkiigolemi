import { desc, eq, inArray } from "drizzle-orm";
import { AlertCircle, ArrowLeft, Check, ExternalLink, Link as LinkIcon, Mail, MapPin, MessageCircle, Package, PackageCheck, Phone, Printer, Scissors, Send, StickyNote, Store, Truck, Undo2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { setOrderCollected, setOrderStatus } from "@/actions/admin";
import { sendPickupMessage, separateArrived, setOrderReady } from "@/actions/facebook";
import { FbOutboxMarker } from "@/components/admin/FbOutboxMarker";
import { OrderSplitForm } from "@/components/admin/OrderSplitForm";
import { fbMessageError, getFbOrderSettings, isEditableOrder, pendingFbMessages, pickupMessage } from "@/lib/fb-orders";
import { flagOrderContact, removeFlag } from "@/actions/customers";
import { AdminSkeleton, Panel, td, th } from "@/components/admin/bits";
import { BoxNowParcel, type ExistingParcel } from "@/components/admin/BoxNowParcel";
import { EcontWaybill, type ExistingWaybill } from "@/components/admin/EcontWaybill";
import { FlagBanner, FlagPanel } from "@/components/admin/Flag";
import { ProductVisual } from "@/components/product/PackShot";
import { ShareButton } from "@/components/ShareButton";
import { StatusPill } from "@/components/StatusPill";
import { btn } from "@/components/ui";
import { db } from "@/db";
import { brands, fbMessages, fbPosts, ORDER_STATUSES, orders, products, supplierOrders, withdrawals } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { boxnowConfig, boxnowTrackingUrl } from "@/lib/boxnow";
import { getBoxNowSettings, missingBoxNowFields } from "@/lib/boxnow-settings";
import { boxnowBlocker, defaultParcel } from "@/lib/boxnow-shipments";
import { courierName } from "@/lib/couriers";
import { econtMode, econtTrackingUrl, parseEvents } from "@/lib/econt";
import { getEcontSettings, missingSenderFields } from "@/lib/econt-settings";
import { defaultWaybill, waybillBlocker } from "@/lib/shipments";
import { stripePaymentUrl } from "@/lib/stripe";
import { findFlag, getFlagIndex } from "@/lib/flags";
import { formatDate, formatPrice, formatTimestamp } from "@/lib/format";
import { DELIVERY_METHODS, orderStatusLabel, site } from "@/lib/site";
import { ColorDot } from "@/components/product/ColorTag";
import { choiceTitle, lineName } from "@/lib/product-colors";
import { ZoomPicture } from "@/components/admin/ZoomPicture";
import { supplyCount, supplyOf } from "@/lib/fb-supply";
import { SupplyBadge } from "@/components/SupplyBadge";
import { LineArrivedButton } from "@/components/admin/LineArrivedButton";

export const metadata: Metadata = { title: "Поръчка" };

/** Why the extension could not write the pickup message, in the admin's words (the codes come from extension/scrape.js). */
const FB_MESSAGE_ERRORS: Record<string, string> = {
  "no-button": "в профила на човека няма бутон „Съобщение“ (не приема съобщения от този профил).",
  "no-box": "чатът с човека не се отвори.",
  "wrong-person": "отвори се чат с друг човек, затова нищо не е написано.",
  draft: "в чата вече има започнато, неизпратено съобщение. Довърши го или го изтрий и опитай пак.",
  "no-type": "текстът не можа да се напише в чата.",
  "no-focus": "текстът не можа да се напише в чата, защото прозорецът на бота остана зад друг прозорец.",
  "no-send": "бутонът за изпращане не се появи.",
  "not-sent": "Facebook не прие съобщението.",
  "no-profile": "профилът на човека в групата не се отвори.",
  timeout: "страницата на човека не се зареди навреме.",
  unsure: "страницата се презареди по средата и не е сигурно дали е тръгнало. Провери в чата, преди да пратиш пак.",
};

async function AdminOrder({ params }: Pick<PageProps<"/admin/porachki/[id]">, "params">) {
  await requireAdmin();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const order = await db.query.orders.findFirst({ where: eq(orders.id, id), with: { items: true } });
  if (!order) notFound();
  const flag = findFlag(await getFlagIndex(), { userId: order.userId, email: order.email, phone: order.phone });
  const [withdrawal] = await db.select().from(withdrawals).where(eq(withdrawals.orderId, order.id)).orderBy(desc(withdrawals.createdAt)).limit(1);
  // Store pickup: "Готова за взимане" (and the message it sends to a customer from the Facebook group), then "Клиентът я взе".
  const pickup = order.delivery === "store" && order.status !== "cancelled";
  const collected = order.status === "delivered";
  const waitingInShop = !collected && (order.readyAt != null || order.status === "shipped");
  const [[message], waiting, pickupSettings] = await Promise.all([
    db.select().from(fbMessages).where(eq(fbMessages.orderId, order.id)).orderBy(desc(fbMessages.id)).limit(1),
    pendingFbMessages(1),
    pickup ? getFbOrderSettings() : null,
  ]);

  // The products' pictures. Hand-typed Facebook items have no product, and a product may have been deleted since.
  const productIds = order.items.map((i) => i.productId).filter((v): v is number => v != null);
  const visuals = productIds.length
    ? await db
        .select({ id: products.id, name: products.name, image: products.image, pack: products.pack, color: products.color, brand: brands.name })
        .from(products)
        .leftJoin(brands, eq(products.brandId, brands.id))
        .where(inArray(products.id, productIds))
    : [];
  const visualOf = new Map(visuals.map((v) => [v.id, v]));
  // An order from the group: where each line's goods are, and whether only part of them has come.
  const fromGroup = order.source === "facebook";
  const supply = fromGroup ? supplyCount(order.items) : null;
  const open = order.status === "new" || order.status === "confirmed";
  const partlyHere = Boolean(supply && open && !order.trackingNumber && !order.readyAt && supply.arrived > 0 && supply.arrived < supply.total);
  // Products still on their way can be marked as come one by one („Пристигна“ on their line).
  const waitsForGoods = fromGroup && open && !order.trackingNumber && !order.readyAt;
  const missingLines = order.items.filter((i) => !i.arrivedAt).length;
  const supplierIds = [...new Set(order.items.map((i) => i.supplierOrderId).filter((v): v is number => v != null))];
  const orderedOn = new Map(
    (supplierIds.length ? await db.select({ id: supplierOrders.id, createdAt: supplierOrders.createdAt }).from(supplierOrders).where(inArray(supplierOrders.id, supplierIds)) : []).map((s) => [s.id, s.createdAt]),
  );
  // The Facebook group posts the lines were ordered under.
  const postIds = [...new Set(order.items.map((i) => i.fbPostId).filter((v): v is number => v != null))];
  const postOf = new Map(
    (postIds.length ? await db.select({ id: fbPosts.id, productName: fbPosts.productName, url: fbPosts.url }).from(fbPosts).where(inArray(fbPosts.id, postIds)) : []).map((p) => [p.id, p]),
  );

  // Econt waybill: either the one already made, or the suggested one for the form.
  const isEcont = order.courier === "econt" && order.delivery !== "store";
  const econtSettings = isEcont ? await getEcontSettings() : null;
  const existing: ExistingWaybill | null =
    isEcont && order.trackingNumber
      ? {
          number: order.trackingNumber,
          pdfUrl: order.waybillUrl,
          trackingUrl: econtTrackingUrl(order.trackingNumber),
          status: order.shipmentStatus,
          events: parseEvents(order.trackingEvents),
          trackedAt: order.trackedAt?.toISOString() ?? null,
          cost: order.shippingCost,
        }
      : null;

  // BOX NOW parcel: the one already made, or the suggested one.
  const isBoxNow = order.courier === "boxnow" && order.delivery === "box";
  const boxnowSettings = isBoxNow ? await getBoxNowSettings() : null;
  const existingParcel: ExistingParcel | null =
    isBoxNow && order.trackingNumber
      ? {
          parcelId: order.trackingNumber,
          labelUrl: order.waybillUrl ?? `/api/admin/boxnow-label/${order.id}`,
          trackingUrl: boxnowTrackingUrl(order.trackingNumber),
          status: order.shipmentStatus,
          events: parseEvents(order.trackingEvents),
          trackedAt: order.trackedAt?.toISOString() ?? null,
        }
      : null;

  return (
    <>
      <Link href="/admin/porachki" className="mb-4 inline-flex items-center gap-2 text-sm font-medium text-ink-soft hover:text-ink">
        <ArrowLeft className="h-4 w-4" />
        Всички поръчки
      </Link>

      {flag && (
        <FlagBanner flag={flag}>
          <p className="mt-1 text-ink-soft">Имейлът или телефонът на тази поръчка съвпада с отбелязан клиент. Обади се за потвърждение, преди да изпратиш.</p>
        </FlagBanner>
      )}

      {withdrawal && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-line bg-sun/25 p-4 text-sm">
          <Undo2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
          <div>
            <p className="text-base font-semibold">Клиентът се е отказал от договора</p>
            <p className="mt-1">
              На {formatTimestamp(withdrawal.createdAt)}
              {withdrawal.details ? ` — само от: ${withdrawal.details}` : " — от цялата поръчка"}.{" "}
              <Link href="/admin/otkazi" className="font-semibold underline underline-offset-2">
                Към отказите
              </Link>
            </p>
          </div>
        </div>
      )}

      {order.status === "cancelled" && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-red-900 shadow-xs">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
          <div className="text-sm">
            <p className="font-semibold text-base text-red-950">Поръчката е отказана</p>
            <p className="mt-1 text-red-800">
              {order.note?.includes("Отказана от клиента")
                ? "Тази поръчка беше отказана директно от клиента от секция „Моите поръчки“. Артикулите са автоматично върнати в складовата наличност."
                : "Тази поръчка е анулирана. Артикулите са възстановени в складовата наличност."}
            </p>
          </div>
        </div>
      )}

      <header className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">{order.name.trim() || order.number}</h1>
        <StatusPill status={order.status} delivery={order.delivery} />
        {order.readyAt && order.status !== "cancelled" && order.status !== "delivered" && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#cdebd3] px-3 py-1 text-sm font-semibold text-[#0f3d26]">
            <PackageCheck className="h-4 w-4" aria-hidden />
            Готова за взимане
          </span>
        )}
        <p className="w-full text-ink-soft">
          {order.name.trim() && `${order.number} · `}
          {formatDate(order.createdAt)}
          {order.source === "facebook" && " · от Facebook групата"}
        </p>
      </header>
      <FbOutboxMarker pending={waiting.length} />

      {partlyHere && supply && (
        <div className="mb-6 flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-line bg-sun/25 p-4 text-sm">
          <div className="flex min-w-0 items-start gap-3">
            <PackageCheck className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
            <div>
              <p className="text-base font-semibold">Поръчката е пристигнала частично</p>
              <p className="mt-1">
                В магазина са {supply.arrived} от {supply.total} бр
                {supply.ordered > 0 && ` · ${supply.ordered} бр са на път`}
                {supply.waiting > 0 && ` · ${supply.waiting} бр още не са поръчани`}. Поръчката чака да дойде всичко. Ако клиентът иска да вземе пристигналото сега, отдели го в нова поръчка: тя става
                „Готова за взимане“ и клиентът получава съобщение.
              </p>
            </div>
          </div>
          <form action={separateArrived.bind(null, order.id)}>
            <button type="submit" className={btn.smPrimary}>
              <Scissors className="h-4 w-4" aria-hidden />
              Отдели пристигналото
            </button>
          </form>
        </div>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Panel>
          <div className="overflow-x-auto p-1">
            <table className="w-full text-[0.95rem] sm:min-w-[30rem]">
              <thead>
                <tr>
                  <th className={th}>Продукт</th>
                  <th className={`${th} hidden text-right sm:table-cell`}>Цена</th>
                  <th className={`${th} hidden text-right sm:table-cell`}>Бр</th>
                  <th className={`${th} text-right`}>Общо</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {order.items.map((i) => {
                  const v = i.productId != null ? visualOf.get(i.productId) : undefined;
                  return (
                    <tr key={i.id}>
                      <td className={td}>
                        <div className="flex items-center gap-3">
                          {v ? (
                            // A click opens the picture large.
                            <ZoomPicture
                              label={lineName(i.name, i.color)}
                              large={<ProductVisual product={v} size={900} className="h-[min(70vh,40rem)] w-full max-w-full object-contain" />}
                            >
                              <span
                                className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl"
                                style={{ background: `color-mix(in srgb, ${v.color} 12%, #f5f5f4)` }}
                              >
                                <ProductVisual product={v} size={112} className="h-[88%] w-[88%]" />
                              </span>
                            </ZoomPicture>
                          ) : (
                            <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl" style={{ background: "#f1ede2" }}>
                              <Package className="h-6 w-6 text-ink-soft" aria-hidden />
                            </span>
                          )}
                          <div className="min-w-0">
                            {v ? (
                              <Link href={`/admin/produkti/${v.id}`} className="font-medium hover:text-forest">
                                {i.name}
                              </Link>
                            ) : (
                              i.name
                            )}
                            {i.color && (
                              <p className="mt-1">
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-lime px-2.5 py-1 text-xs font-semibold">
                                  <ColorDot name={i.color} />
                                  {choiceTitle([i.color])}: {i.color}
                                </span>
                              </p>
                            )}
                            {i.deliveryTime && <p className="mt-1 text-xs font-semibold text-tomato">Срок за доставка: {i.deliveryTime}</p>}
                            <p className="text-xs text-ink-soft">Арт. № {i.sku}</p>
                            {/* On a phone the price and pieces go under the name instead of their own columns. */}
                            <p className="mt-0.5 text-sm tabular-nums sm:hidden">
                              {formatPrice(i.price)} × {i.qty} бр
                            </p>
                            {i.fbPostId != null && postOf.get(i.fbPostId) && (
                              <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs">
                                <Link href={`/admin/facebook/${i.fbPostId}`} className="font-semibold text-forest hover:underline">
                                  Пост: {postOf.get(i.fbPostId)!.productName}
                                </Link>
                                {postOf.get(i.fbPostId)!.url && (
                                  <a href={postOf.get(i.fbPostId)!.url!} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-ink-soft hover:underline">
                                    във Facebook <ExternalLink className="h-3 w-3" aria-hidden />
                                  </a>
                                )}
                              </p>
                            )}
                            {fromGroup && order.status !== "cancelled" && (
                              <p className="mt-1 flex flex-wrap items-center gap-2">
                                <SupplyBadge state={supplyOf(i)} since={i.arrivedAt ?? (i.supplierOrderId != null ? orderedOn.get(i.supplierOrderId) : undefined)} />
                                {i.notifiedAt && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-[#cdebd3] px-2.5 py-0.5 text-xs font-semibold text-[#0f3d26]" title="Съобщение във Facebook, че продуктът е в магазина">
                                    <MessageCircle className="h-3.5 w-3.5" aria-hidden />
                                    Писано на клиента {formatDate(i.notifiedAt)}
                                  </span>
                                )}
                                {waitsForGoods && !i.arrivedAt && <LineArrivedButton lineId={i.id} name={lineName(i.name, i.color)} last={missingLines === 1} pickup={order.delivery === "store"} />}
                              </p>
                            )}
                            {i.productId == null && i.fbPostId != null && i.price === 0 && (
                              <p className="mt-1 text-xs font-semibold text-tomato">Цената не е въведена: въведи я в „Постове“ под От Facebook.</p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className={`${td} hidden text-right tabular-nums sm:table-cell`}>{formatPrice(i.price)}</td>
                      <td className={`${td} hidden text-right tabular-nums sm:table-cell`}>{i.qty}</td>
                      <td className={`${td} text-right font-semibold tabular-nums`}>{formatPrice(i.price * i.qty)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <dl className="space-y-2 border-t border-line p-5 text-[0.95rem]">
            <div className="flex justify-between">
              <dt className="text-ink-soft">Продукти</dt>
              <dd className="tabular-nums">{formatPrice(order.subtotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-ink-soft">Доставка</dt>
              <dd className="tabular-nums">{order.shipping === 0 ? "Безплатно" : formatPrice(order.shipping)}</dd>
            </div>
            {order.discount > 0 && (
              <div className="flex justify-between text-forest">
                <dt>Отстъпка с {order.pointsUsed} точки</dt>
                <dd className="font-semibold tabular-nums">−{formatPrice(order.discount)}</dd>
              </div>
            )}
            <div className="flex justify-between text-lg font-bold">
              <dt>{order.payment === "card" ? "Общо (с карта)" : order.delivery === "store" ? "Общо (в магазина)" : "Общо (наложен платеж)"}</dt>
              <dd className="tabular-nums">{formatPrice(order.total)}</dd>
            </div>
            {order.payment === "card" && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-sm">
                <dt className="text-ink-soft">Плащане с карта</dt>
                <dd className="flex items-center gap-2">
                  {order.refundedAt ? (
                    <span className="rounded-full bg-sand px-2.5 py-0.5 font-semibold">Върнато {formatDate(order.refundedAt)}</span>
                  ) : order.paidAt ? (
                    <span className="rounded-full bg-lime/60 px-2.5 py-0.5 font-semibold">Платено {formatDate(order.paidAt)}</span>
                  ) : (
                    <span className="rounded-full bg-tomato px-2.5 py-0.5 font-semibold text-white">Не е платено</span>
                  )}
                  {order.stripePaymentIntent && (
                    <a href={stripePaymentUrl(order.stripePaymentIntent)} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-2">
                      в Stripe
                    </a>
                  )}
                </dd>
              </div>
            )}
          </dl>
          {isEditableOrder(order) && <OrderSplitForm orderId={order.id} lines={order.items.map((i) => ({ id: i.id, name: i.name, qty: i.qty, color: i.color }))} />}
        </Panel>

        <div className="space-y-6">
          {pickup && pickupSettings && (
            <Panel className="p-5">
              <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
                <Store className="h-5 w-5 text-forest" aria-hidden />
                Взимане от магазина
              </h2>
              {collected ? (
                <p role="status" className="mt-3 flex items-center gap-2 rounded-2xl bg-[#cdebd3] px-4 py-3 text-sm font-semibold text-[#0f3d26]">
                  <Check className="h-5 w-5" aria-hidden />
                  Клиентът я взе. Поръчката е приключена.
                </p>
              ) : waitingInShop ? (
                <>
                  <p className="mt-3 text-sm">
                    {order.readyAt ? (
                      <>
                        Отбелязана като готова на <span className="font-semibold">{formatDate(order.readyAt)}</span>. Следващите коментари на клиента отварят нова поръчка.
                      </>
                    ) : (
                      "Чака клиента в магазина."
                    )}
                  </p>
                  <form action={setOrderCollected.bind(null, order.id)} className="mt-4">
                    <button type="submit" className={`${btn.primary} w-full`}>
                      <Check className="h-5 w-5" aria-hidden />
                      Клиентът я взе
                    </button>
                  </form>
                  <p className="mt-1.5 text-center text-xs text-ink-soft">Натисни, когато клиентът вземе поръчката и плати. Статусът става „Взета“.</p>
                  {!fromGroup ? null : message ? (
                    <p
                      role="status"
                      className={`mt-3 rounded-2xl px-4 py-3 text-sm ${message.status === "sent" ? "bg-[#cdebd3] text-[#0f3d26]" : message.status === "failed" ? "bg-tomato/10 text-tomato" : "bg-sun/30"}`}
                    >
                      {message.status === "sent"
                        ? `Съобщението е изпратено в чата на ${message.name} на ${formatDate(message.sentAt ?? message.createdAt)}.`
                        : message.status === "failed"
                          ? `Съобщението не беше изпратено: ${FB_MESSAGE_ERRORS[fbMessageError(message.error).code] ?? `нещо не се получи (${message.error})`}${
                              fbMessageError(message.error).detail ? ` [${fbMessageError(message.error).detail}]` : ""
                            }`
                          : "Съобщението чака разширението. То го изпраща, щом Chrome с разширението е отворен (обикновено до минута-две)."}
                    </p>
                  ) : (
                    <p className="mt-3 rounded-2xl bg-sand px-4 py-3 text-sm text-ink-soft">
                      {order.fbUserId ? "Няма изпратено съобщение." : "Профилът на клиента във Facebook не е известен, затова съобщение не се изпраща само. Обади се или му пиши на ръка."}
                    </p>
                  )}
                  {order.readyAt && (
                    <div className="mt-4 flex flex-wrap gap-2">
                      {order.fbUserId && message?.status !== "pending" && (
                        <form action={sendPickupMessage.bind(null, order.id)}>
                          <button type="submit" className={btn.ghost}>
                            <Send className="h-5 w-5" aria-hidden />
                            {message?.status === "sent" ? "Изпрати пак" : "Изпрати съобщение"}
                          </button>
                        </form>
                      )}
                      <form action={setOrderReady.bind(null, order.id, false)}>
                        <button type="submit" className="inline-flex h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold text-ink-soft transition hover:bg-sand hover:text-ink">
                          <Undo2 className="h-4 w-4" aria-hidden />
                          Още не е готова
                        </button>
                      </form>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <p className="mt-3 text-sm text-ink-soft">
                    {!fromGroup
                      ? "Когато поръчката е събрана в магазина, натисни бутона."
                      : !pickupSettings.notify
                        ? "Когато стоката е в магазина, натисни бутона. Съобщението при „Готова за взимане“ е изключено, затова на клиента няма да се пише. Ако искаш да му се пише, след това натисни „Изпрати съобщение“."
                      : order.fbUserId
                        ? `Когато стоката е в магазина, натисни бутона. Разширението ще напише на ${order.name} в чата във Facebook кои продукти го чакат.`
                        : "Когато стоката е в магазина, натисни бутона. Профилът на клиента във Facebook не е известен, затова съобщение няма да се изпрати само."}
                  </p>
                  <form action={setOrderReady.bind(null, order.id, true)} className="mt-4">
                    <button type="submit" className={`${btn.primary} w-full`}>
                      <PackageCheck className="h-5 w-5" aria-hidden />
                      Готова за взимане
                    </button>
                  </form>
                  {supply && supply.waiting > 0 && (
                    <p className="mt-2 rounded-2xl bg-sand px-4 py-3 text-sm text-ink-soft">
                      {supply.waiting} бр от тази поръчка не са отбелязани като поръчани. „Готова за взимане“ значи, че ги имаш в магазина: те излизат от „Колко да се поръча“ и не се поръчват.
                    </p>
                  )}
                  {/* The customer is here already: nothing is on its way from the supplier, so it can be closed without the message. */}
                  {!supply || supply.ordered === 0 ? (
                    <form action={setOrderCollected.bind(null, order.id)} className="mt-2">
                      <button type="submit" className={`${btn.ghost} w-full`}>
                        <Check className="h-5 w-5" aria-hidden />
                        Клиентът я взе сега
                      </button>
                    </form>
                  ) : (
                    supply.arrived > 0 && (
                      <p className="mt-3 rounded-2xl bg-sand px-4 py-3 text-sm text-ink-soft">
                        Клиентът е тук за пристигналото? Натисни „Отдели пристигналото“ горе, а в новата поръчка — „Клиентът я взе“.
                      </p>
                    )
                  )}
                  {order.fbUserId && !pickupSettings.notify && (
                    <p className="mt-3 rounded-2xl bg-sand px-4 py-3 text-sm text-ink-soft">
                      Съобщението при „Готова за взимане“ е изключено (Админ → От Facebook → Настройки): клиентът няма да получи нищо.
                    </p>
                  )}
                  {order.fbUserId && pickupSettings.notify && (
                    <details className="mt-3">
                      <summary className="cursor-pointer text-sm font-semibold text-ink-soft hover:text-ink">Какво ще получи клиентът</summary>
                      <p className="mt-2 whitespace-pre-line rounded-2xl bg-sand px-4 py-3 text-sm">{pickupMessage(pickupSettings.message, order, order.items)}</p>
                    </details>
                  )}
                </>
              )}
            </Panel>
          )}

          <Panel className="p-5">
            <h2 className="font-display text-lg font-semibold">Статус</h2>
            <form action={setOrderStatus.bind(null, order.id)} className="mt-4 flex gap-2">
              <label htmlFor="status" className="sr-only">
                Нов статус
              </label>
              <select id="status" name="status" defaultValue={order.status} className="field flex-1">
                {ORDER_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {orderStatusLabel(s, order.delivery)}
                  </option>
                ))}
              </select>
              <button type="submit" className={btn.primary}>
                Запази
              </button>
            </form>
            <p className="mt-3 text-sm text-ink-soft">При отказ количествата се връщат автоматично в наличност.</p>
          </Panel>

          <Panel className="p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold">Доставка & Товарителница</h2>
              {order.courier && (
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    order.courier === "econt"
                      ? "bg-blue-100 text-blue-900"
                      : order.courier === "speedy"
                      ? "bg-red-100 text-red-900"
                      : order.courier === "boxnow"
                      ? "bg-emerald-100 text-emerald-900"
                      : "bg-teal-100 text-teal-900"
                  }`}
                >
                  {courierName(order.courier) ?? order.courier}
                </span>
              )}
            </div>
            <div className="mt-3 space-y-2 text-sm">
              <div className="flex items-start gap-2.5">
                <Truck className="mt-0.5 h-4 w-4 shrink-0 text-forest" />
                <div>
                  <p className="font-semibold text-ink">
                    {DELIVERY_METHODS.find((d) => d.id === order.delivery)?.label ?? order.delivery}
                  </p>
                  {order.officeName && (
                    <p className="mt-0.5 text-ink">
                      {order.officeName}{" "}
                      {order.officeCode && <span className="text-xs text-ink-soft">(код: {order.officeCode})</span>}
                    </p>
                  )}
                  <p className="mt-0.5 text-xs text-ink-soft">
                    {order.city}, {order.address}
                  </p>
                </div>
              </div>

              {isEcont && econtSettings ? (
                <EcontWaybill
                  // The form keeps what it was opened with: when the order changes (a product taken out, another
                  // total), it starts over, so the waybill is not made for the old amount and contents.
                  key={JSON.stringify(defaultWaybill(order, econtSettings))}
                  orderId={order.id}
                  live={econtMode().live}
                  existing={existing}
                  blocker={waybillBlocker(order)}
                  missingSettings={missingSenderFields(econtSettings)}
                  defaults={defaultWaybill(order, econtSettings)}
                  pickupPossible={econtSettings.senderMode === "address"}
                  payout={econtSettings.codTemplate ? econtSettings.codLabel || `споразумение № ${econtSettings.codTemplate}` : null}
                />
              ) : isBoxNow && boxnowSettings ? (
                <BoxNowParcel
                  // As for Econt above: a changed order starts the form over.
                  key={JSON.stringify(defaultParcel(order, boxnowSettings))}
                  orderId={order.id}
                  configured={boxnowConfig().configured}
                  existing={existingParcel}
                  blocker={boxnowBlocker(order)}
                  missingSettings={missingBoxNowFields(boxnowSettings)}
                  defaults={defaultParcel(order, boxnowSettings)}
                  paidByCard={order.payment === "card"}
                  dropOff={boxnowSettings.originType !== "warehouse"}
                  dropOffLocker={boxnowSettings.dropOffLocker}
                />
              ) : order.trackingNumber ? (
                <div className="mt-4 rounded-xl border border-line bg-sand/40 p-3">
                  <p className="text-xs text-ink-soft">Номер на товарителница:</p>
                  <p className="font-mono text-base font-bold text-forest">{order.trackingNumber}</p>
                  {order.waybillUrl && (
                    <a
                      href={order.waybillUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-forest hover:underline"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Печат на товарителница (PDF)
                    </a>
                  )}
                </div>
              ) : order.delivery !== "store" ? (
                <div className="mt-3 rounded-xl border border-dashed border-line bg-sand/20 p-3 text-xs text-ink-soft">
                  <p className="font-medium text-ink">Готово за генериране на товарителница</p>
                  <p className="mt-0.5">
                    Куриер: {courierName(order.courier) ?? "не е избран"} ·
                    Код: {order.officeCode || "До адрес"} · {order.payment === "card" ? "без наложен платеж (с карта)" : `НП: ${formatPrice(order.total)}`}
                  </p>
                </div>
              ) : null}
            </div>
          </Panel>

          <Panel className="p-5">
            <h2 className="font-display text-lg font-semibold">Клиент</h2>
            <p className="mt-3 font-semibold">{order.name}</p>
            {order.userId ? (
              <Link href={`/admin/potrebiteli/${order.userId}`} className="text-sm font-semibold text-forest hover:underline">
                Профил и всички поръчки
              </Link>
            ) : (
              <p className="text-sm text-ink-soft">Поръчка без регистрация</p>
            )}
            <ul className="mt-3 space-y-2.5 text-[0.95rem]">
              <li className="flex gap-3">
                <LinkIcon className="mt-0.5 h-4 w-4 shrink-0 text-forest" aria-hidden />
                <a href={`/porachka/${order.number}`} target="_blank" rel="noopener noreferrer" className="hover:underline">
                  Страницата на поръчката за клиента
                </a>
              </li>
              <li className="pl-7">
                <ShareButton url={`/porachka/${order.number}`} title={`Поръчка ${order.number} · ${site.name}`} label="Изпрати я на клиента" menuClassName="left-0 top-full mt-2" />
              </li>
              {order.fbUserId && (
                <li className="flex gap-3">
                  <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-forest" aria-hidden />
                  <a href={`${site.facebookUrl}/user/${order.fbUserId}/`} target="_blank" rel="noopener noreferrer" className="hover:underline">
                    Профилът във Facebook групата
                  </a>
                </li>
              )}
              {/* An order gathered from Facebook comments may have neither. */}
              {order.phone && (
                <li className="flex gap-3">
                  <Phone className="mt-0.5 h-4 w-4 shrink-0 text-forest" aria-hidden />
                  <a href={`tel:${order.phone.replace(/\s/g, "")}`} className="hover:underline">
                    {order.phone}
                  </a>
                </li>
              )}
              {order.email && (
                <li className="flex gap-3">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-forest" aria-hidden />
                  <a href={`mailto:${order.email}`} className="break-all hover:underline">
                    {order.email}
                  </a>
                </li>
              )}
              <li className="flex gap-3">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-forest" aria-hidden />
                <span>
                  {order.city}, {order.address}
                </span>
              </li>
              {order.note && (
                <li className="flex gap-3">
                  <StickyNote className="mt-0.5 h-4 w-4 shrink-0 text-forest" aria-hidden />
                  <span className="whitespace-pre-line">{order.note}</span>
                </li>
              )}
            </ul>
          </Panel>

          <Panel className="p-5">
            <FlagPanel flag={flag} mark={flagOrderContact.bind(null, order.id)} clear={flag ? removeFlag.bind(null, flag.id) : undefined} />
          </Panel>
        </div>
      </div>
    </>
  );
}

export default function Page({ params }: PageProps<"/admin/porachki/[id]">) {
  return (
    <Suspense fallback={<AdminSkeleton />}>
      <AdminOrder params={params} />
    </Suspense>
  );
}
