import { asc, desc, eq, inArray } from "drizzle-orm";
import { AlertCircle, ArrowLeft, ArrowLeftRight, Check, Combine, CreditCard, ExternalLink, Link as LinkIcon, Mail, MapPin, MessageCircle, PackageCheck, PackageX, Pencil, Printer, Scissors, Send, StickyNote, Store, Truck, Undo2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { setOrderCollected, setOrderStatus, undoCall } from "@/actions/admin";
import { sendPickupMessage, separateArrived, setOrderReady } from "@/actions/facebook";
import { CallButton } from "@/components/admin/CallButton";
import { CustomerOrdersPanel, OrderTurnLink } from "@/components/admin/CustomerOrders";
import { FbOutboxMarker } from "@/components/admin/FbOutboxMarker";
import { SeparateButton } from "@/components/admin/OrderMerge";
import { OpenWizard, OrderWizard, type WizardOrder } from "@/components/admin/OrderWizard";
import { OpenEditor, OrderEditor } from "@/components/admin/OrderEditor";
import { AdminNote, SettleButton, ShipDay } from "@/components/admin/OrderPlan";
import { OrderSplitForm } from "@/components/admin/OrderSplitForm";
import { UnpaidStory } from "@/components/admin/UnpaidStory";
import { fbMessageError, getFbOrderSettings, isEditableOrder, pendingFbMessages, pickupMessage } from "@/lib/fb-orders";
import { flagOrderContact, removeFlag } from "@/actions/customers";
import { AdminSkeleton, Panel, td, th } from "@/components/admin/bits";
import { BoxNowParcel, type ExistingParcel } from "@/components/admin/BoxNowParcel";
import { EcontWaybill, type ExistingWaybill } from "@/components/admin/EcontWaybill";
import { FlagBanner, FlagPanel } from "@/components/admin/Flag";
import { OrderCarrier, OrderThumb, PaymentBadge, PaymentLine } from "@/components/admin/OrderBits";
import { ProductVisual } from "@/components/product/PackShot";
import { ShareButton } from "@/components/ShareButton";
import { StatusPill } from "@/components/StatusPill";
import { btn } from "@/components/ui";
import { db } from "@/db";
import { brands, fbMessages, fbPosts, type Order, ORDER_STATUSES, type OrderItem, orderItems, orders, products, withdrawals } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { boxnowConfig, boxnowTrackingUrl } from "@/lib/boxnow";
import { getBoxNowSettings, missingBoxNowFields } from "@/lib/boxnow-settings";
import { boxnowBlocker, defaultParcel } from "@/lib/boxnow-shipments";
import { savedOffice } from "@/lib/courier-offices";
import { courierName } from "@/lib/couriers";
import { deliveryChangeBlocker, fullPlaceOf, isPaid, mergeCandidates, ordersMergedInto, separateBlocker } from "@/lib/order-changes";
import { editBlocker } from "@/lib/order-edit";
import { cardPaid, dueWhere, paidShipping } from "@/lib/order-money";
import { sofiaDay } from "@/lib/season";
import { econtMode, econtTrackingUrl, parseEvents } from "@/lib/econt";
import { getEcontSettings, missingSenderFields } from "@/lib/econt-settings";
import { shortLines } from "@/lib/stock";
import { chargesCustomerByMistake, defaultWaybill, deliveryPayer, waybillBlocker } from "@/lib/shipments";
import { isAwaitingPayment, shownStatus, stripePaymentUrl } from "@/lib/stripe";
import { findFlag, getFlagIndex } from "@/lib/flags";
import { deletionDay } from "@/lib/cancelled-orders";
import { formatDate, formatDay, formatPrice, formatTimestamp } from "@/lib/format";
import { callsAbout } from "@/lib/order-events";
import { ordersOfCustomers } from "@/lib/customer-orders";
import { orderWeight } from "@/lib/product-weight";
import { DELIVERY_METHODS, orderStatusLabel, site } from "@/lib/site";
import { wasNeverPaid } from "@/lib/unpaid-story";
import { ChoiceMark } from "@/components/product/ColorTag";
import { choiceTitle, lineName } from "@/lib/product-colors";
import { ZoomPicture } from "@/components/admin/ZoomPicture";
import { fbGoStamp } from "@/lib/fb-live";
import { MESSAGE_PROBLEMS } from "@/lib/fb-live-text";
import { supplyCount, supplyOf } from "@/lib/fb-supply";
import { SupplyBadge } from "@/components/SupplyBadge";
import { LineArrivedButton } from "@/components/admin/LineArrivedButton";

export const metadata: Metadata = { title: "Поръчка" };

async function AdminOrder({ params }: Pick<PageProps<"/admin/porachki/[id]">, "params">) {
  await requireAdmin();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const order = await db.query.orders.findFirst({ where: eq(orders.id, id), with: { items: { orderBy: asc(orderItems.id), with: { product: { columns: { name: true, description: true } } } } } });
  if (!order) notFound();
  // Put into another order: everything about it is there.
  if (order.mergedIntoId != null) redirect(`/admin/porachki/${order.mergedIntoId}`);
  // The orders that were put into this one, and the customer's others that could be.
  const [merged, others] = await Promise.all([ordersMergedInto(order.id), mergeCandidates(order)]);
  const joinedIds = [order.id, ...merged.map((m) => m.id)];
  const flag = findFlag(await getFlagIndex(), { userId: order.userId, email: order.email, phone: order.phone });
  const [withdrawal] = await db.select().from(withdrawals).where(inArray(withdrawals.orderId, joinedIds)).orderBy(desc(withdrawals.createdAt)).limit(1);
  // Store pickup: "Готова за взимане" (and the message it sends to a customer from the Facebook group), then "Клиентът я взе".
  const pickup = order.delivery === "store" && order.status !== "cancelled";
  const collected = order.status === "delivered";
  const waitingInShop = !collected && (order.readyAt != null || order.status === "shipped");
  const [[message], waiting, pickupSettings, goStamp, notThere, deletedOn, calls, customers] = await Promise.all([
    db.select().from(fbMessages).where(eq(fbMessages.orderId, order.id)).orderBy(desc(fbMessages.id)).limit(1),
    pendingFbMessages(1),
    pickup ? getFbOrderSettings() : null,
    fbGoStamp(),
    // Opened again after it was cancelled, when some of its goods had been sold on the site meanwhile.
    order.status === "new" || order.status === "confirmed" ? shortLines(order.id) : [],
    order.status === "cancelled" ? deletionDay(order.id) : null,
    callsAbout([order.id]),
    ordersOfCustomers([order]),
  ]);
  const called = calls.get(order.id) ?? null;
  // The customer's orders before and after this one, with what was in them.
  const customer = customers.get(order.id)!;
  const customerIds = [...customer.earlier, ...customer.later].map((o) => o.id);
  const goodsOf = new Map<number, string>();
  if (customerIds.length) {
    const rows = await db.select({ orderId: orderItems.orderId, name: orderItems.name, color: orderItems.color, qty: orderItems.qty }).from(orderItems).where(inArray(orderItems.orderId, customerIds)).orderBy(asc(orderItems.id));
    for (const r of rows) goodsOf.set(r.orderId, [goodsOf.get(r.orderId), `${lineName(r.name, r.color)} × ${r.qty}`].filter(Boolean).join(", "));
  }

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
  const deliveryBlocker = deliveryChangeBlocker(order);
  const goodsBlocker = editBlocker(order);
  // Paid by card, and then changed: what is to be given back or still to be got.
  const unsettled = isPaid(order) && order.status !== "cancelled" && (order.refundDue > 0 || order.dueOnDelivery > 0);
  const today = sofiaDay();
  const partlyHere = Boolean(supply && open && !order.trackingNumber && !order.readyAt && supply.arrived > 0 && supply.arrived < supply.total);
  // Products still on their way can be marked as come one by one („Пристигна“ on their line).
  const waitsForGoods = fromGroup && open && !order.trackingNumber && !order.readyAt;
  const missingLines = order.items.filter((i) => !i.arrivedAt).length;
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
      <Link href={fromGroup ? "/admin/porachki?ot=fb" : "/admin/porachki"} className="mb-4 inline-flex items-center gap-2 text-sm font-medium text-ink-soft hover:text-ink">
        <ArrowLeft className="h-4 w-4" />
        {fromGroup ? "Поръчки от Facebook и бота" : "Поръчки от сайта"}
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

      {notThere.length > 0 && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-line bg-sun/25 p-4 text-sm">
          <PackageX className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold">Няма достатъчно наличност за тази поръчка</p>
            <p className="mt-1">Докато беше отказана, част от продуктите се продадоха в сайта. Провери дали ги имаш, преди да я изпратиш:</p>
            <ul className="mt-1.5 space-y-0.5">
              {notThere.map((l, i) => (
                <li key={i}>
                  {lineName(l.name, l.color)}: <strong>не стигат {l.missing} бр.</strong>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {isAwaitingPayment(order) && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-line bg-sun/25 p-4 text-sm">
          <CreditCard className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold">Чака плащане с карта — не я изпращай още</p>
            <p className="mt-1">
              Щом клиентът плати или избере плащане {order.delivery === "store" ? "в магазина" : "при доставка"}, поръчката минава при новите и идва известие. Довършва я от{" "}
              <Link href={`/porachka/${order.number}`} className="font-semibold underline underline-offset-2">
                своята страница
              </Link>
              , там може да смени и куриера. Ако ти се обади по телефона, можеш да го избереш вместо него от същото място.
            </p>
            <UnpaidStory order={order} />
          </div>
        </div>
      )}

      {order.status === "cancelled" && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-red-900 shadow-xs">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold text-base text-red-950">Поръчката е отказана</p>
            <p className="mt-1 text-red-800">
              {order.note?.includes("Отказана от клиента")
                ? "Тази поръчка беше отказана директно от клиента от секция „Моите поръчки“."
                : "Тази поръчка е анулирана."}
            </p>
            <p className="mt-1 text-red-800">
              {deletedOn ? `Ще се изтрие сама около ${formatDay(deletedOn)}` : "Няма да се изтрие: има плащане, товарителница или отказ от договор, или е била изпратена."}
            </p>
            {wasNeverPaid(order) && <UnpaidStory order={order} />}
          </div>
        </div>
      )}

      {/* At a glance: who, with which courier, and whether the money is here. */}
      <header className="mb-5">
        <div className="flex items-center justify-between gap-3 sm:justify-start sm:gap-6">
          {/* The line before the logo is cut off when a long name pushes the logo to a row of its own. */}
          <div className="-ml-3 flex min-w-0 flex-wrap items-center gap-y-2 overflow-hidden py-0.5">
            <h1 className="min-w-0 break-words px-3 font-display text-xl font-bold leading-tight tracking-tight sm:text-3xl">{order.name.trim() || order.number}</h1>
            <span className="-ml-px flex min-h-8 items-center border-l border-ink/30 px-3">
              <OrderCarrier order={order} large />
            </span>
          </div>
          <PaymentBadge order={order} large />
        </div>
        <p className="mt-1.5 text-ink-soft">
          {order.name.trim() && `${order.number} · `}
          {formatDate(order.createdAt)}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <StatusPill status={shownStatus(order)} delivery={order.delivery} />
          {order.readyAt && order.status !== "cancelled" && order.status !== "delivered" && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#cdebd3] px-2.5 py-1 text-xs font-semibold text-[#0f3d26]">
              <PackageCheck className="h-3.5 w-3.5" aria-hidden />
              Готова за взимане
            </span>
          )}
          {fromGroup && <span className="rounded-full bg-[#e2ecfb] px-2.5 py-1 text-xs font-semibold text-[#1b3f7a]">От Facebook групата</span>}
          {order.delivery !== "store" && (
            <span className="font-medium">
              {DELIVERY_METHODS.find((d) => d.id === order.delivery)?.label ?? order.delivery}
              {order.city && ` · ${order.city}`}
            </span>
          )}
        </div>
        <OrderTurnLink orders={customer} />
      </header>
      <FbOutboxMarker pending={waiting.length} stamp={goStamp} />

      {unsettled && (
        <div className="mb-6 rounded-2xl border border-line bg-[#ffe3bd] p-4 text-sm text-[#4a1f00]">
          <p className="text-lg font-bold">
            {order.refundDue > 0 ? `За връщане на клиента: ${formatPrice(order.refundDue)}` : `Клиентът доплаща ${formatPrice(order.dueOnDelivery)} ${dueWhere(order.delivery)}`}
          </p>
          <p className="mt-1">
            Платени са с карта {formatPrice(cardPaid(order))}, а поръчката вече е {formatPrice(order.total)}.{" "}
            {order.refundDue > 0
              ? "Сайтът не връща пари сам. Върни ги от Stripe и после го отбележи тук."
              : order.delivery === "box"
                ? "На автомат не може да се плаща. Клиентът може да ги плати с карта на malkiigolemi.com/plati, преди да изпратиш поръчката."
                : order.delivery === "store"
                  ? "Вземи ги, когато клиентът дойде."
                  : "Включи ги като наложен платеж в товарителницата. Ако ги получиш по друг начин, отбележи го, преди да я направиш."}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {order.refundDue > 0 && order.stripePaymentIntent && (
              <a href={stripePaymentUrl(order.stripePaymentIntent)} target="_blank" rel="noopener noreferrer" className={btn.sm}>
                <ExternalLink className="h-4 w-4" aria-hidden />
                Отвори плащането в Stripe
              </a>
            )}
            {order.refundDue > 0 ? (
              <SettleButton key={`r${order.refundDue}`} orderId={order.id} side="refund" amount={order.refundDue} label="Върнах ги" question={`Върна ли на клиента ${formatPrice(order.refundDue)}?`} />
            ) : (
              (!order.trackingNumber || order.delivery === "box") && (
                <SettleButton key={`d${order.dueOnDelivery}`} orderId={order.id} side="due" amount={order.dueOnDelivery} label="Доплатено е" question={`Получи ли от клиента ${formatPrice(order.dueOnDelivery)}?`} />
              )
            )}
          </div>
        </div>
      )}

      <Panel className={`mb-6 grid gap-6 p-5 ${open ? "md:grid-cols-2" : ""}`}>
        {open && <ShipDay key={order.shipOn ?? ""} orderId={order.id} day={order.shipOn} today={today} pickup={order.delivery === "store"} done={order.readyAt != null} />}
        <AdminNote key={order.adminNote ?? ""} orderId={order.id} note={order.adminNote ?? ""} />
      </Panel>

      {partlyHere && supply && (
        <div className="mb-6 flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-line bg-sun/25 p-4 text-sm">
          <div className="flex min-w-0 items-start gap-3">
            <PackageCheck className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
            <div>
              <p className="text-base font-semibold">Поръчката е пристигнала частично</p>
              <p className="mt-1">
                В магазина са {supply.arrived} от {supply.total} бр. Поръчката чака да дойде всичко. Ако клиентът иска да вземе пристигналото сега, отдели го в нова поръчка: тя става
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

      {others.length > 0 && (
        <section className="mb-6 rounded-card border-2 border-forest/25 bg-paper p-4 shadow-soft sm:p-5">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
            <Combine className="h-5 w-5 shrink-0 text-forest" aria-hidden />
            {others.length === 1 ? "Клиентът има още една неизпратена поръчка" : `Клиентът има още ${others.length} неизпратени поръчки`}
          </h2>
          {others.some((o) => !o.blocker) && (
            <p className="mt-1 text-sm text-ink-soft">
              Можеш да ги събереш в една пратка. Сайтът ще те пита какво да направи и ще ти покаже всичко, преди да го запише. Платеното остава.
            </p>
          )}
          <ul className="mt-3 divide-y divide-line">
            {others.map((o) => (
              <li key={o.id} className="py-4 first:pt-1 last:pb-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <Link href={`/admin/porachki/${o.id}`} className="font-bold underline underline-offset-2">
                        {o.number}
                      </Link>
                      <OrderCarrier order={o} />
                    </p>
                    <p className="mt-0.5 text-sm text-ink-soft">
                      {o.name.trim() && `${o.name} · `}
                      <span className="whitespace-nowrap">{formatDate(o.createdAt)}</span> · <span className="font-bold text-ink">{formatPrice(o.total)}</span>
                    </p>
                  </div>
                  <PaymentBadge order={o} />
                </div>
                <p className="mt-1.5 text-sm">{o.items.map((i) => `${lineName(i.name, i.color)} × ${i.qty}`).join(", ")}</p>
                {o.blocker && <p className="mt-2 rounded-2xl bg-sand px-4 py-2.5 text-sm">{o.blocker}</p>}
              </li>
            ))}
          </ul>
          {others.some((o) => !o.blocker) && (
            <OpenWizard orderId={order.id} start="merge" className={`${btn.primary} mt-4 w-full sm:w-auto`}>
              <Combine className="h-5 w-5" aria-hidden />
              Обедини поръчките
            </OpenWizard>
          )}
        </section>
      )}
      {open && <OrderWizard main={{ ...wizardOrder(order), office: savedOffice(order.delivery, order.courier, order.officeCode), card: order.payment === "card", fixed: deliveryBlocker }} others={others.map((o) => ({ ...wizardOrder(o), blocker: o.blocker }))} />}

      {!goodsBlocker && (
        <OrderEditor
          orderId={order.id}
          number={order.number}
          email={order.email.trim()}
          fromGroup={fromGroup}
          lines={order.items.map((i) => ({ id: i.id, name: i.name, color: i.color, qty: i.qty, price: i.price, picture: (i.productId != null && visualOf.get(i.productId)) || null }))}
        />
      )}

      {/* The customer's other orders come last on a phone and under the goods on a wide screen. */}
      <div className="grid items-start gap-6 xl:grid-cols-[1.6fr_1fr] xl:grid-rows-[auto_1fr]">
        <Panel>
          <div className="overflow-x-auto p-1">
            <table className="w-full text-[0.95rem]">
              <thead>
                <tr>
                  <th className={`${th} pb-1`}>Продукт</th>
                  <th className={`${th} pb-1 text-right`}>Общо</th>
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
                              <OrderThumb product={v} className="h-16 w-16 rounded-xl" />
                            </ZoomPicture>
                          ) : (
                            <OrderThumb product={undefined} className="h-16 w-16 rounded-xl" />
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
                                  <ChoiceMark name={i.color} />
                                  {choiceTitle([i.color])}: {i.color}
                                </span>
                              </p>
                            )}
                            {i.deliveryTime && <p className="mt-1 text-xs font-semibold text-tomato">Срок за доставка: {i.deliveryTime}</p>}
                            <p className="text-xs text-ink-soft">Арт. № {i.sku}</p>
                            {/* More than one piece stands out: that is what is missed when the parcel is packed. */}
                            <p className="mt-0.5 tabular-nums">
                              {formatPrice(i.price)} × <span className={i.qty > 1 ? "font-bold" : undefined}>{i.qty} бр</span>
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
                                <SupplyBadge state={supplyOf(i)} since={i.arrivedAt} />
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
                      <td className={`${td} whitespace-nowrap text-right font-bold tabular-nums`}>{formatPrice(i.price * i.qty)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {open && (
            <div className="border-t border-line px-5 py-4">
              {goodsBlocker ? (
                <p className="text-sm text-ink-soft">{goodsBlocker}</p>
              ) : (
                <OpenEditor orderId={order.id} start="goods" className={`${btn.primary} w-full sm:w-auto`}>
                  <Pencil className="h-5 w-5" aria-hidden />
                  Промени продуктите
                </OpenEditor>
              )}
            </div>
          )}
          <div className="border-t border-line px-5 py-4">
            <dl className="space-y-1 text-[0.95rem]">
              <div className="flex justify-between gap-3">
                <dt className="text-ink-soft">Продукти</dt>
                <dd className="tabular-nums">{formatPrice(order.subtotal)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-ink-soft">Доставка</dt>
                <dd className="tabular-nums">{order.shopPaysShipping ? "Поета от магазина" : order.shipping === 0 ? "Безплатно" : formatPrice(order.shipping)}</dd>
              </div>
              {order.discount > 0 && (
                <div className="flex justify-between gap-3 text-forest">
                  <dt>Отстъпка с {order.pointsUsed} точки</dt>
                  <dd className="font-semibold tabular-nums">−{formatPrice(order.discount)}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3 text-lg font-bold">
                <dt>{order.dueOnDelivery > 0 || order.refundDue > 0 ? "Общо" : order.payment === "card" ? "Общо (с карта)" : order.delivery === "store" ? "Общо (в магазина)" : "Общо (наложен платеж)"}</dt>
                <dd className="whitespace-nowrap tabular-nums">{formatPrice(order.total)}</dd>
              </div>
              {(order.dueOnDelivery > 0 || order.refundDue > 0) && (
                <>
                  <div className="flex justify-between gap-3">
                    <dt className="text-ink-soft">Платено с карта</dt>
                    <dd className="tabular-nums">{formatPrice(cardPaid(order))}</dd>
                  </div>
                  <div className="flex justify-between gap-3 font-bold text-[#6e2c00]">
                    <dt>{order.refundDue > 0 ? "За връщане" : `Доплаща ${dueWhere(order.delivery)}`}</dt>
                    <dd className="tabular-nums">{formatPrice(order.refundDue || order.dueOnDelivery)}</dd>
                  </div>
                </>
              )}
            </dl>
            <div className="mt-3">
              <PaymentLine order={order} />
            </div>
          </div>
          {merged.length > 0 && (
            <div className="border-t border-line px-5 py-4 text-sm">
              <h2 className="flex items-center gap-2 text-base font-semibold">
                <Combine className="h-4 w-4 shrink-0 text-forest" aria-hidden />
                Обединена от {merged.length + 1} поръчки
              </h2>
              <ul className="mt-2 space-y-3">
                {merged.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                    <p className="min-w-0">
                      <span className="font-semibold">{m.number}</span> от {formatDate(m.createdAt)} · {formatPrice(m.total)}
                      {m.payment === "card" && (m.refundedAt ? " · парите са върнати" : m.paidAt ? " · платена с карта" : "")}
                      {m.stripePaymentIntent && (
                        <>
                          {" · "}
                          <a href={stripePaymentUrl(m.stripePaymentIntent)} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-2">
                            в Stripe
                          </a>
                        </>
                      )}
                    </p>
                    {!separateBlocker(order) && (
                      <SeparateButton
                        mainId={order.id}
                        otherId={m.id}
                        becomes={[
                          `${m.number} пак става отделна поръчка за ${formatPrice(m.total)}. ${fullPlaceOf(m)}.`,
                          `${order.number} остава за ${formatPrice(order.total - (order.payment === "card" ? m.subtotal - m.discount + paidShipping(m) : m.subtotal - m.discount))}. ${fullPlaceOf(order)}.`,
                        ]}
                      />
                    )}
                  </li>
                ))}
              </ul>
              {isPaid(order) && [paidShipping(order) - merged.reduce((sum, m) => sum + paidShipping(m), 0), ...merged.map(paidShipping)].filter((s) => s > 0).length > 1 && (
                <p className="mt-3 rounded-2xl bg-sun/25 px-4 py-3">
                  Клиентът е платил доставка повече от веднъж (общо {formatPrice(paidShipping(order))}), а пратката е една. Парите не са пипани. Ако решиш да му върнеш едната доставка, това става от Stripe.
                </p>
              )}
            </div>
          )}
          {isEditableOrder(order) && <OrderSplitForm orderId={order.id} lines={order.items.map((i) => ({ id: i.id, name: i.name, qty: i.qty, color: i.color }))} />}
        </Panel>

        <div className="space-y-6 xl:row-span-2">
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
                          ? `Съобщението не беше изпратено: ${MESSAGE_PROBLEMS[fbMessageError(message.error).code] ?? `нещо не се получи (${message.error})`}${
                              fbMessageError(message.error).detail ? ` [${fbMessageError(message.error).detail}]` : ""
                            }`
                          : "Съобщението чака разширението. То го изпраща, щом Chrome с разширението е отворен (до няколко секунди). Какво прави ботът в момента се вижда най-горе в „От Facebook“."}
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
                  {/* The customer is here already: it can be closed without the message. */}
                  <form action={setOrderCollected.bind(null, order.id)} className="mt-2">
                    <button type="submit" className={`${btn.ghost} w-full`}>
                      <Check className="h-5 w-5" aria-hidden />
                      Клиентът я взе сега
                    </button>
                  </form>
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

              {open &&
                (deliveryBlocker ? (
                  <p className="mt-3 rounded-2xl bg-sand px-4 py-3 text-sm text-ink-soft">{deliveryBlocker}</p>
                ) : (
                  <OpenWizard orderId={order.id} start="delivery" className={`${btn.sm} mt-3 w-full`}>
                    <ArrowLeftRight className="h-4 w-4" aria-hidden />
                    Смени куриера или мястото
                  </OpenWizard>
                ))}

              {!goodsBlocker && !pickup && (
                <div className="mt-4 rounded-2xl border border-line p-3.5">
                  <p className="font-semibold">Кой плаща доставката?</p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {(["customer", "shop"] as const).map((who) => {
                      const active = (order.shipping === 0) === (who === "shop");
                      const face = (
                        <>
                          <span className="block font-bold">{who === "shop" ? "Магазинът" : "Клиентът"}</span>
                          {active && <span className="block text-xs">{who === "shop" ? "безплатна за клиента" : formatPrice(order.shipping)}</span>}
                        </>
                      );
                      return active ? (
                        <p key={who} aria-current="true" className="flex min-h-14 flex-col items-center justify-center rounded-xl bg-ink px-2 py-1.5 text-center text-white">
                          {face}
                        </p>
                      ) : (
                        <OpenEditor key={who} orderId={order.id} start={who} className="min-h-14 rounded-xl border-2 border-line px-2 py-1.5 text-center transition hover:border-ink">
                          {face}
                        </OpenEditor>
                      );
                    })}
                  </div>
                  <p className="mt-2 text-xs text-ink-soft">
                    {order.shopPaysShipping ? "Поета е за тази поръчка: остава така и ако смениш продуктите или куриера." : order.shipping === 0 ? "Безплатна е за клиента." : "Натисни „Магазинът“, ако поемаш доставката вместо клиента."} Преди да се запише, виждаш новата сума.
                  </p>
                </div>
              )}

              {isEcont && econtSettings ? (
                <EcontWaybill
                  // The form keeps what it was opened with: when the order changes (a product taken out, another
                  // total), it starts over, so the waybill is not made for the old amount and contents.
                  key={JSON.stringify([deliveryPayer(order, econtSettings), defaultWaybill(order, econtSettings)])}
                  orderId={order.id}
                  live={econtMode().live}
                  existing={existing}
                  blocker={waybillBlocker(order)}
                  missingSettings={missingSenderFields(econtSettings)}
                  defaults={defaultWaybill(order, econtSettings)}
                  goods={orderWeight(order.items)}
                  usualWeight={econtSettings.defaultWeight}
                  payer={deliveryPayer(order, econtSettings)}
                  wrongPayer={(order.status === "new" || order.status === "confirmed") && chargesCustomerByMistake(order, econtSettings)}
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
                  goods={orderWeight(order.items)}
                  usualWeight={boxnowSettings.defaultWeight}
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
                    Код: {order.officeCode || "До адрес"} · {order.payment === "card" && order.dueOnDelivery === 0 ? "без наложен платеж (с карта)" : `НП: ${formatPrice(order.payment === "card" ? order.dueOnDelivery : order.total)}`}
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
                <li className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <CallButton id={order.id} phone={order.phone} called={called} />
                  {called && (
                    <form action={undoCall.bind(null, order.id)}>
                      <button type="submit" className="min-h-11 px-1 text-xs font-medium text-ink-soft underline underline-offset-2 hover:text-ink" title="Маха последното „Звъняно“">
                        По грешка е, махни
                      </button>
                    </form>
                  )}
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

        <CustomerOrdersPanel orders={customer} goods={goodsOf} />
      </div>
    </>
  );
}

/** An order in the words of the admin's questions (OrderWizard). */
const wizardOrder = (o: Order & { items: OrderItem[] }): WizardOrder => ({
  id: o.id,
  number: o.number,
  place: fullPlaceOf(o),
  delivery: { delivery: DELIVERY_METHODS.find((d) => d.id === o.delivery)?.id ?? "office", courier: o.courier, officeCode: o.officeCode, city: o.city, address: o.address },
  total: o.total,
  payment: o.payment === "card" ? (o.paidAt ? "Платена с карта" : "Не е платена") : o.delivery === "store" ? "Плаща в магазина" : "Наложен платеж",
  goods: o.items.map((i) => `${lineName(i.name, i.color)} × ${i.qty}`).join(", "),
  email: o.email.trim(),
});

export default function Page({ params }: PageProps<"/admin/porachki/[id]">) {
  return (
    <Suspense fallback={<AdminSkeleton />}>
      <AdminOrder params={params} />
    </Suspense>
  );
}
