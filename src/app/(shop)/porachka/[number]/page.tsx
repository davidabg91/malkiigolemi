import { eq } from "drizzle-orm";
import { Banknote, CircleCheck, Clock, CreditCard, Loader2, MapPin, PackageCheck, Phone, ShoppingBag, Store, Undo2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { after, connection } from "next/server";
import { Suspense } from "react";
import { payOnDelivery, payOrder } from "@/actions/payment";
import { OrderProgress } from "@/components/account/OrderProgress";
import { OrderVisit } from "@/components/OrderVisit";
import { PixelPurchase } from "@/components/PixelEvents";
import { PushToggle } from "@/components/PushToggle";
import { CardPanel } from "@/components/order/CardPanel";
import { CashElsewhere } from "@/components/order/CashElsewhere";
import { OrderHero } from "@/components/order/OrderHero";
import { ShipmentCard } from "@/components/order/ShipmentCard";
import { CourierLogo } from "@/components/couriers/CourierLogos";
import { ColorTag } from "@/components/product/ColorTag";
import { ProductVisual } from "@/components/product/PackShot";
import { StoreLocation } from "@/components/StoreLocation";
import { btn } from "@/components/ui";
import { db } from "@/db";
import { type Order, orders } from "@/db/schema";
import { OrderDeliveryChoice, type DeliveryNow } from "@/components/OrderDeliveryChoice";
import { panelKeyHere } from "@/lib/card-panel";
import { quoteOnDelivery } from "@/lib/delivery-quote";
import { savedOffice } from "@/lib/courier-offices";
import { courierName, isCourierId } from "@/lib/couriers";
import { canChooseDelivery } from "@/lib/fb-orders";
import { cardPaid, dueWhere } from "@/lib/order-money";
import { formatDate, formatPrice } from "@/lib/format";
import { ordersMergedInto } from "@/lib/order-changes";
import type { OrderStage } from "@/lib/order-look";
import { DELIVERY_METHODS, type DeliveryId, site } from "@/lib/site";
import { pushConfigured, vapidPublicKey } from "@/lib/push";
import { shipmentPhase } from "@/lib/shipment-phase";
import { syncShipmentsIfStale } from "@/lib/shipments";
import { awaitsCardPayment, isAwaitingPayment, PAY_DEADLINE_HOURS, paymentState } from "@/lib/stripe";
import { supplyCount, supplyOf } from "@/lib/fb-supply";
import { SupplyBadge } from "@/components/SupplyBadge";

// Anybody with the link sees the order, without an account: the number in the address is the key to it.
export const metadata: Metadata = { title: "Вашата поръчка", robots: { index: false } };

type Props = PageProps<"/porachka/[number]">;

const CARD = "rounded-tile bg-paper p-5 shadow-soft sm:p-7";
const H2 = "font-display text-lg font-bold";

/** The other way to finish an unpaid card order: pay on delivery. Its delivery price is asked anew, as free delivery needs a card. */
async function CashOption({ order }: { order: Order }) {
  const { shipping } = await quoteOnDelivery(order);
  const total = order.subtotal + shipping - order.discount;
  return (
    <form action={payOnDelivery.bind(null, order.number, shipping)}>
      <button type="submit" className={`${btn.ghost} w-full px-3!`}>
        <Banknote className="h-5 w-5" aria-hidden />
        {order.delivery === "store" ? "Плати в магазина" : "Плати при доставка"} {formatPrice(total)}
      </button>
      {shipping !== order.shipping && (
        <p className="mt-2 text-sm text-ink-soft">
          {order.shipping === 0
            ? `Безплатната доставка е само при плащане с карта в сайта. При плащане на куриера доставката е ${formatPrice(shipping)}.`
            : `При плащане на куриера доставката е ${formatPrice(shipping)} вместо ${formatPrice(order.shipping)}.`}
        </p>
      )}
    </form>
  );
}

async function Confirmation({ params, searchParams }: Props) {
  // Always as it is now, never drawn ahead of time.
  await connection();
  const [{ number }, { plashtane, ot }] = await Promise.all([params, searchParams]);
  const order = await db.query.orders.findFirst({ where: eq(orders.number, number), with: { items: { with: { product: { with: { brand: true, category: { with: { parent: true } } } } } } } });
  if (!order) notFound();
  // Put into another order of the customer: the link from its e-mail leads there.
  if (order.mergedIntoId != null) {
    const [into] = await db.select({ number: orders.number }).from(orders).where(eq(orders.id, order.mergedIntoId)).limit(1);
    if (into) redirect(`/porachka/${encodeURIComponent(into.number)}`);
  }
  const merged = await ordersMergedInto(order.id);
  // Back from Stripe before its webhook arrived: ask Stripe directly.
  const payment = await paymentState(order);
  const justPaid = payment === "paid";
  const paid = Boolean(order.paidAt) || justPaid;
  const unpaid = awaitsCardPayment(order) && !justPaid;
  // To a locker only paid parcels go: from there cash on delivery comes together with another place.
  const canChange = unpaid && isAwaitingPayment(order);
  const cashToo = canChange && order.delivery !== "box";
  const delivery = DELIVERY_METHODS.find((d) => d.id === order.delivery);
  const pickup = order.delivery === "store";
  const fromGroup = order.source === "facebook";
  const cancelled = order.status === "cancelled";
  const courier = courierName(order.courier);
  const stage: OrderStage = cancelled
    ? "cancelled"
    : unpaid
      ? "unpaid"
      : order.status === "delivered"
        ? "delivered"
        : pickup && (order.status === "shipped" || order.readyAt)
          ? "ready"
          : order.status === "shipped"
            ? "shipped"
            : order.status === "confirmed"
              ? "confirmed"
              : "placed";
  // The courier says that the parcel waits for the customer in the office or the locker.
  const waits = stage === "shipped" && Boolean(order.trackingNumber) && shipmentPhase(order.shipmentStatus) === "waiting";
  // Back from paying, but the bank's answer has not come yet. While Stripe still waits for a payment, there was none.
  const back = unpaid && plashtane === "uspeshno";
  const confirming = back && payment !== "open";
  const panelKey = unpaid && !confirming ? await panelKeyHere() : null;
  // Straight from the checkout, where the card was chosen: the panel opens by itself.
  const paying = panelKey !== null && plashtane === "karta";
  const name = order.name.trim().split(" ")[0];
  const title = fromGroup
    ? `Здравейте, ${name}!`
    : {
        unpaid: confirming ? `Още малко, ${name}!` : paying ? `Остава само плащането, ${name}!` : `Остава една стъпка, ${name}!`,
        placed: `Благодарим, ${name}!`,
        confirmed: `Подготвяме поръчката ти, ${name}!`,
        shipped: waits ? `Пратката те чака, ${name}!` : `Пътува към теб, ${name}!`,
        ready: `Поръчката те чака, ${name}!`,
        delivered: `Благодарим ти, ${name}!`,
        cancelled: "Поръчката е отказана",
      }[stage];
  // An order gathered from the Facebook group: this page is where its customer follows it.
  const text = fromGroup
    ? cancelled
      ? "Поръчката е отказана."
      : order.status === "delivered"
        ? "Поръчката е получена. Благодарим Ви!"
        : order.status === "shipped"
          ? "Поръчката е изпратена с куриер."
          : pickup
            ? order.readyAt
              ? "Поръчката е в магазина и Ви чака."
              : "Поръчката е записана. Ще Ви пишем, когато продуктите пристигнат."
            : order.readyAt
              ? "Поръчката ще бъде изпратена с куриер на посочените от Вас данни."
              : "Поръчката е записана за доставка с куриер. Изпращаме я, щом продуктите пристигнат."
    : {
        unpaid: confirming ? "Записахме поръчката ти и чакаме банката да потвърди плащането." : paying ? "Записахме поръчката ти," : "Записахме поръчката ти. Подготвяме я, щом избереш как ще платиш.",
        placed: `Поръчката ти е ${paid ? "платена и " : ""}приета.${order.phone ? ` Ще ти се обадим на ${order.phone} за потвърждение.` : ""}`,
        confirmed: pickup ? "Потвърдена е. Ще ти пишем, когато е готова за взимане от магазина." : "Потвърдена е. Ще ти пишем, когато я предадем на куриера.",
        shipped: waits
          ? `Можеш да я вземеш${order.officeName ? ` от ${order.officeName}` : ""}.`
          : `Изпратихме поръчката ти${courier ? ` с ${courier}` : ""}.`,
        ready: "Готова е за взимане от магазина.",
        delivered: `Поръчката е ${pickup ? "взета" : "доставена"}. Радваме се, че пазарува от нас.`,
        cancelled: "Тя няма да бъде изпратена.",
      }[stage];
  // An order from the group still waiting for its goods: what of it has come to the shop.
  const showSupply = fromGroup && !cancelled && (order.status === "new" || order.status === "confirmed") && !order.trackingNumber;
  const supply = showSupply ? supplyCount(order.items) : null;
  const partlyHere = Boolean(supply && !order.readyAt && supply.arrived > 0 && supply.arrived < supply.total);
  // Ask the courier where the parcel is, for the next look at this page.
  if (order.trackingNumber && !cancelled && order.status !== "delivered") after(() => syncShipmentsIfStale());
  // The customer of an order from the group chooses here: from the shop, or sent by courier.
  const deliveryNow: DeliveryNow | null = canChooseDelivery(order)
    ? {
        delivery: (delivery?.id ?? "store") as DeliveryId,
        courier: isCourierId(order.courier) ? order.courier : "",
        office: savedOffice(order.delivery, order.courier, order.officeCode),
        city: pickup ? "" : order.city,
        address: pickup ? "" : order.address,
        name: order.name,
        phone: order.phone,
      }
    : null;

  return (
    <div className="mx-auto max-w-2xl lg:max-w-5xl">
      {/* The admin sees when the customer of an unpaid order came in, also after it was cancelled for that. */}
      {order.payment === "card" && !paid && plashtane !== "karta" && <OrderVisit number={order.number} from={ot === "imeil" ? "imeil" : plashtane === "otkaz" ? "stripe" : "drugo"} />}
      {!fromGroup && !unpaid && !cancelled && (
        <PixelPurchase
          number={order.number}
          value={order.total}
          items={order.items.map((i) => ({ sku: i.sku, productId: i.productId, qty: i.qty, price: i.price }))}
        />
      )}
      <OrderHero stage={stage} number={order.number} date={formatDate(order.createdAt)} title={title} small={paying}>
        {text}
      </OrderHero>

      <div className="mt-5 grid gap-5 lg:mt-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:items-start lg:gap-6">
        <div className="grid min-w-0 gap-5 lg:gap-6">
          {unpaid && (
            <section className={`${CARD} ring-2 ring-[#ffb89a]`}>
              {confirming ? (
                <p role="status" className="flex items-center gap-3 font-semibold">
                  <Loader2 className="h-6 w-6 shrink-0 animate-spin text-[#e2551f]" aria-hidden />
                  Плащането се потвърждава… Обнови страницата след малко.
                </p>
              ) : (
                <>
                  <h2 className={H2}>{paying ? "Плащане с карта" : "Плащането не е завършено"}</h2>
                  <p className="mt-1.5 text-ink-soft">
                    {paying
                      ? "Щом платиш, подготвяме поръчката."
                      : back
                      ? "Плащането не мина. Опитай пак или избери друг начин."
                      : plashtane === "greshka"
                      ? "Страницата за плащане не можа да се отвори. Опитай отново или ни се обади."
                      : plashtane === "cena"
                        ? "Цената на доставката току-що се промени. Виж новата сума и избери отново."
                        : plashtane === "opitai"
                          ? "Не успяхме да сменим начина на плащане. Опитай отново след малко или ни се обади."
                          : cashToo
                            ? `Плати с карта или избери да платиш ${pickup ? "в магазина" : "при доставка"}, за да подготвим поръчката.`
                            : canChange
                              ? "Плати с карта или избери да платиш при доставка, за да подготвим поръчката."
                              : "Плати с карта, за да подготвим поръчката."}
                  </p>
                  {panelKey && (
                    <div className="mt-5">
                      <CardPanel key={String(paying)} number={order.number} total={order.total} stripeKey={panelKey} auto={paying} />
                    </div>
                  )}
                  {paying && canChange && <p className="mt-4 border-t border-line pt-4 font-semibold">Предпочиташ друг начин?</p>}
                  <div className={`grid max-w-md gap-3 ${panelKey ? "mt-3" : "mt-5"}`}>
                    {!panelKey && (
                      <form action={payOrder.bind(null, order.number)}>
                        <button type="submit" className={`${btn.primary} h-14! w-full text-[1.05rem]`}>
                          <CreditCard className="h-5 w-5" aria-hidden />
                          Плати с карта {formatPrice(order.total)}
                        </button>
                      </form>
                    )}
                    {cashToo && (
                      <Suspense fallback={<div className="h-12 animate-pulse rounded-full bg-sand" aria-hidden />}>
                        <CashOption order={order} />
                      </Suspense>
                    )}
                  </div>
                  {canChange && (
                    <div className="mt-3">
                      <CashElsewhere
                        number={order.number}
                        fromBox={order.delivery === "box"}
                        shippingNow={order.shipping}
                        now={{ courier: isCourierId(order.courier) ? order.courier : null, city: pickup ? "" : order.city, address: order.delivery === "address" ? order.address : "" }}
                      />
                    </div>
                  )}
                  {order.status === "new" && (
                    <p className="mt-5 flex items-start gap-2.5 rounded-2xl bg-[#fff1ea] px-4 py-3 text-sm text-[#5a1d08]">
                      <Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                      Ако не я довършиш до {PAY_DEADLINE_HOURS} часа от поръчването, се отказва автоматично.
                    </p>
                  )}
                </>
              )}
            </section>
          )}

          {cancelled && paid && (
            <section className={`${CARD} flex items-start gap-3.5`}>
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#e7f8e2] text-[#1c8436]">
                <Undo2 className="h-6 w-6" aria-hidden />
              </span>
              <p className="min-w-0 flex-1">
                <span className="block font-bold">{order.refundedAt ? "Парите са върнати" : "Връщаме ти парите"}</span>
                <span className="mt-0.5 block text-ink-soft">
                  {order.refundedAt
                    ? `Сумата ${formatPrice(cardPaid(order))} е върната по картата на ${formatDate(order.refundedAt)}. Банката я показва до няколко работни дни.`
                    : `Платената сума ${formatPrice(cardPaid(order))} се връща по картата. Обади ни се, ако не я получиш до няколко дни.`}
                </span>
              </p>
            </section>
          )}

          {/* An order from the Facebook group follows its own steps, told in the text above. */}
          {!unpaid && !cancelled && (!fromGroup || order.trackingNumber) && (
            <section className={CARD}>
              <h2 className={H2}>{fromGroup ? "Пратката" : "Докъде е поръчката"}</h2>
              {!fromGroup && <OrderProgress status={stage === "ready" ? "shipped" : order.status} pickup={pickup} />}
              <ShipmentCard order={order} className={fromGroup ? "mt-4" : "mt-6"} />
            </section>
          )}

          {pushConfigured() && !cancelled && order.status !== "delivered" && <PushToggle publicKey={vapidPublicKey()} orderNumber={order.number} />}

          {partlyHere && supply && (
            <section className="flex items-start gap-3.5 rounded-tile bg-[#cdebd3] p-5 text-[#0f3d26] sm:p-7">
              <PackageCheck className="mt-0.5 h-7 w-7 shrink-0" aria-hidden />
              <div>
                <h2 className={H2}>Част от продуктите пристигнаха</h2>
                <p className="mt-1">
                  {supply.arrived} от {supply.total} бр вече са в магазина (отбелязани са по-долу).{" "}
                  {pickup ? "Ако искате, минете да ги вземете сега, а останалите ще Ви чакат. Иначе ще Ви пишем, когато пристигне всичко." : "Ще изпратим поръчката, когато пристигне всичко."}
                </p>
              </div>
            </section>
          )}

          <section className={CARD}>
            <h2 className={H2}>
              Продукти <span className="font-normal text-ink-soft">{order.items.reduce((n, i) => n + i.qty, 0)} бр.</span>
            </h2>
            {merged.length > 0 && (
              <p className="mt-2 rounded-2xl bg-[#e8f3ff] px-4 py-3 text-sm text-[#0b3358]">
                {fromGroup ? "Тук са и продуктите Ви" : "Тук са и продуктите ти"} от {merged.length === 1 ? "поръчка" : "поръчки"} <strong>{merged.map((m) => m.number).join(", ")}</strong>. Пътуват заедно.
              </p>
            )}
            <ul className="mt-2 divide-y divide-line">
              {order.items.map((i) => {
                const p = i.product;
                // Its page opens only while customers can see the product and its category.
                const href = p?.active && p.category?.active !== false && p.category?.parent?.active !== false ? `/produkt/${p.slug}` : null;
                const picture = (
                  <span
                    className="grid h-[4.75rem] w-[4.75rem] shrink-0 place-items-center overflow-hidden rounded-2xl"
                    style={{ background: p ? `color-mix(in srgb, ${p.color} 12%, #f6ece6)` : "#f6ece6" }}
                  >
                    {p ? (
                      <ProductVisual product={{ name: i.name, image: p.image, pack: p.pack, color: p.color, brand: p.brand?.name ?? null }} size={112} className="h-[88%] w-[88%] object-contain" />
                    ) : (
                      <ShoppingBag className="h-7 w-7 text-ink-soft" aria-hidden />
                    )}
                  </span>
                );
                return (
                  <li key={i.id} className="flex items-start gap-4 py-4 last:pb-0">
                    {href ? (
                      <Link href={href} tabIndex={-1} aria-hidden>
                        {picture}
                      </Link>
                    ) : (
                      picture
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold leading-snug">{href ? <Link href={href} className="hover:underline">{i.name}</Link> : i.name}</p>
                      {i.color && <ColorTag name={i.color} className="mt-1.5" />}
                      {i.deliveryTime && !showSupply && <p className="mt-1 text-sm text-ink-soft">Срок за доставка: {i.deliveryTime}</p>}
                      {showSupply && (
                        <p className="mt-1.5">
                          <SupplyBadge state={supplyOf(i)} forCustomer />
                        </p>
                      )}
                      <p className="mt-1.5 flex items-baseline justify-between gap-3">
                        <span className="text-sm text-ink-soft">{i.qty > 1 ? `${i.qty} бр. × ${formatPrice(i.price)}` : "1 бр."}</span>
                        <span className="font-bold tabular-nums">{formatPrice(i.price * i.qty)}</span>
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          {deliveryNow && <OrderDeliveryChoice key={`${order.delivery}-${order.officeCode ?? ""}`} number={order.number} now={deliveryNow} />}
        </div>

        <div className="grid min-w-0 gap-5 lg:gap-6">
          <section className={CARD}>
            <h2 className={H2}>Сума</h2>
            <dl className="mt-3 space-y-2.5">
              <div className="flex justify-between gap-4">
                <dt className="text-ink-soft">Продукти</dt>
                <dd className="font-medium tabular-nums">{formatPrice(order.subtotal)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-ink-soft">Доставка</dt>
                <dd className={`font-medium tabular-nums ${order.shipping === 0 ? "text-[#1c8436]" : ""}`}>{order.shipping === 0 ? "Безплатно" : formatPrice(order.shipping)}</dd>
              </div>
              {order.discount > 0 && (
                <div className="flex justify-between gap-4 text-[#1c8436]">
                  <dt>Отстъпка с {order.pointsUsed} точки</dt>
                  <dd className="font-semibold tabular-nums">−{formatPrice(order.discount)}</dd>
                </div>
              )}
              <div className="flex items-baseline justify-between gap-4 border-t border-line pt-3 text-xl font-bold">
                <dt>Общо</dt>
                <dd className="tabular-nums">{formatPrice(order.total)}</dd>
              </div>
              {(order.dueOnDelivery > 0 || order.refundDue > 0) && (
                <>
                  <div className="flex justify-between gap-4">
                    <dt className="text-ink-soft">Платено с карта</dt>
                    <dd className="font-medium tabular-nums">{formatPrice(cardPaid(order))}</dd>
                  </div>
                  {!cancelled && (
                    <div className="flex justify-between gap-4 font-semibold">
                      <dt>{order.refundDue > 0 ? "За връщане" : `Остава ${dueWhere(order.delivery)}`}</dt>
                      <dd className="tabular-nums">{formatPrice(order.refundDue || order.dueOnDelivery)}</dd>
                    </div>
                  )}
                </>
              )}
            </dl>
            {!cancelled && (
              <p
                className={`mt-4 flex items-center gap-2.5 rounded-2xl px-4 py-3 text-sm font-semibold ${
                  order.payment !== "card" ? "bg-[#fff0d6] text-[#6e3a00]" : paid ? "bg-[#e0f6da] text-[#0d3d16]" : "bg-[#fff1ea] text-[#5a1d08]"
                }`}
              >
                {order.payment !== "card" ? pickup ? <Store className="h-5 w-5 shrink-0" aria-hidden /> : <Banknote className="h-5 w-5 shrink-0" aria-hidden /> : paid ? <CircleCheck className="h-5 w-5 shrink-0" aria-hidden /> : <CreditCard className="h-5 w-5 shrink-0" aria-hidden />}
                {order.payment === "card" ? (paid ? "Платено с карта" : "Чака плащане с карта") : pickup ? "Плащане в магазина" : "Наложен платеж"}
              </p>
            )}
          </section>

          <section className={CARD}>
            <h2 className={H2}>{pickup ? "Взимане от магазина" : "Доставка"}</h2>
            {pickup ? (
              <StoreLocation className="mt-4" />
            ) : (
              <>
                <div className="mt-3 flex items-center justify-between gap-3">
                  <p className="text-ink-soft">{order.delivery === "box" ? "До автомат" : order.delivery === "office" ? "До офис" : "До адрес"}</p>
                  {isCourierId(order.courier) ? (
                    <CourierLogo courier={order.courier} className={`w-auto ${order.courier === "econt" ? "h-5" : "h-9"}`} />
                  ) : (
                    <strong>{courier ?? "Куриер"}</strong>
                  )}
                </div>
                <div className="mt-3 flex items-start gap-3 rounded-2xl bg-sand/70 p-4">
                  <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-tomato" aria-hidden />
                  <div className="min-w-0">
                    {order.officeName && <p className="font-semibold">{order.officeName}</p>}
                    <p className={order.officeName ? "text-sm text-ink-soft" : "font-semibold"}>{[order.city, order.address].filter(Boolean).join(", ")}</p>
                    {order.officeCode && <p className="mt-1 text-xs text-ink-soft">Код {order.officeCode}</p>}
                  </div>
                </div>
              </>
            )}
          </section>

          <section className={CARD}>
            <h2 className={H2}>{fromGroup ? "Имате въпрос?" : "Имаш въпрос?"}</h2>
            <div className="mt-4 grid gap-3">
              <a href={site.phoneHref} className={btn.ghost}>
                <Phone className="h-4 w-4" aria-hidden />
                {site.phone}
              </a>
              <Link href="/" className={btn.primary}>
                Продължи с пазаруването
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

export default function Page({ params, searchParams }: Props) {
  return (
    <div className="container-shop pt-5 sm:pt-10">
      <Suspense fallback={<div className="mx-auto h-96 max-w-2xl animate-pulse rounded-[2rem] bg-sand lg:max-w-5xl" aria-hidden />}>
        <Confirmation params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
