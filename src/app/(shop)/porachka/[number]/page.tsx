import { eq } from "drizzle-orm";
import { Banknote, Check, CreditCard, Loader2, Truck, X } from "lucide-react";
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
import { StoreLocation } from "@/components/StoreLocation";
import { TrackingTimeline } from "@/components/TrackingTimeline";
import { btn } from "@/components/ui";
import { db } from "@/db";
import { type Order, orders } from "@/db/schema";
import { OrderDeliveryChoice, type DeliveryNow } from "@/components/OrderDeliveryChoice";
import { quoteOnDelivery } from "@/lib/delivery-quote";
import { boxnowTrackingUrl } from "@/lib/boxnow";
import { savedOffice } from "@/lib/courier-offices";
import { courierName, isCourierId } from "@/lib/couriers";
import { econtTrackingUrl, parseEvents } from "@/lib/econt";
import { canChooseDelivery } from "@/lib/fb-orders";
import { formatDate, formatPrice } from "@/lib/format";
import { ordersMergedInto } from "@/lib/order-changes";
import { DELIVERY_METHODS, type DeliveryId, site } from "@/lib/site";
import { pushConfigured, vapidPublicKey } from "@/lib/push";
import { syncShipmentsIfStale } from "@/lib/shipments";
import { awaitsCardPayment, isAwaitingPayment, PAY_DEADLINE_HOURS, syncPayment } from "@/lib/stripe";
import { lineName } from "@/lib/product-colors";
import { supplyCount, supplyOf } from "@/lib/fb-supply";
import { SupplyBadge } from "@/components/SupplyBadge";

// Anybody with the link sees the order, without an account: the number in the address is the key to it.
export const metadata: Metadata = { title: "Вашата поръчка", robots: { index: false } };

type Props = PageProps<"/porachka/[number]">;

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
            ? `Безплатната доставка е само при плащане с карта. При плащане на куриера доставката е ${formatPrice(shipping)}.`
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
  const order = await db.query.orders.findFirst({ where: eq(orders.number, number), with: { items: true } });
  if (!order) notFound();
  // Put into another order of the customer: the link from its e-mail leads there.
  if (order.mergedIntoId != null) {
    const [into] = await db.select({ number: orders.number }).from(orders).where(eq(orders.id, order.mergedIntoId)).limit(1);
    if (into) redirect(`/porachka/${encodeURIComponent(into.number)}`);
  }
  const merged = await ordersMergedInto(order.id);
  // Back from Stripe before its webhook arrived: ask Stripe directly.
  const justPaid = await syncPayment(order);
  const paid = Boolean(order.paidAt) || justPaid;
  const unpaid = awaitsCardPayment(order) && !justPaid;
  // To a locker only paid parcels go.
  const cashToo = unpaid && isAwaitingPayment(order) && order.delivery !== "box";
  const delivery = DELIVERY_METHODS.find((d) => d.id === order.delivery);
  const pickup = order.delivery === "store";
  const fromGroup = order.source === "facebook";
  const cancelled = order.status === "cancelled";
  const courier = courierName(order.courier);
  // Where an order from the site has got to, once the shop has moved it on from "new".
  const progress =
    order.status === "confirmed"
      ? pickup
        ? "е потвърдена и се подготвя за взимане от магазина."
        : "е потвърдена и се подготвя за изпращане."
      : order.status === "shipped"
        ? pickup
          ? "е готова и те чака в магазина."
          : `е изпратена${courier ? ` с ${courier}` : ""}.`
        : order.status === "delivered"
          ? pickup
            ? "е взета. Благодарим ти!"
            : "е доставена. Благодарим ти!"
          : cancelled
            ? "е отказана."
            : null;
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
    <div className="mx-auto max-w-2xl">
      {/* The admin sees when the customer of an unpaid order came in, also after it was cancelled for that. */}
      {order.payment === "card" && !paid && <OrderVisit number={order.number} from={ot === "imeil" ? "imeil" : plashtane === "otkaz" ? "stripe" : "drugo"} />}
      {!fromGroup && !unpaid && !cancelled && (
        <PixelPurchase
          number={order.number}
          value={order.total}
          items={order.items.map((i) => ({ sku: i.sku, productId: i.productId, qty: i.qty, price: i.price }))}
        />
      )}
      <div className="relative isolate overflow-hidden rounded-tile bg-forest-deep px-6 py-12 text-center text-cream sm:px-10">
        <span className="absolute -left-16 -top-16 -z-10 h-56 w-56 rounded-full bg-forest" aria-hidden />
        <span className="mx-auto grid h-16 w-16 animate-rise place-items-center rounded-full bg-lime text-ink">
          {cancelled ? <X className="h-8 w-8" strokeWidth={2.5} aria-hidden /> : unpaid ? <CreditCard className="h-8 w-8" strokeWidth={2} aria-hidden /> : <Check className="h-8 w-8" strokeWidth={2.5} aria-hidden />}
        </span>
        <h1 className="mt-6 font-display text-3xl font-semibold tracking-tight">
          {fromGroup ? "Здравейте" : cancelled ? "Здравей" : unpaid ? "Остава една стъпка" : "Благодарим"}, {order.name.split(" ")[0]}!
        </h1>
        <p className="mt-3 text-cream/75">
          {fromGroup ? (
            // An order gathered from the Facebook group: this page is where its customer follows it.
            <>
              Поръчка <strong className="text-lime">{order.number}</strong>{" "}
              {order.status === "cancelled"
                ? "е отказана."
                : order.status === "delivered"
                  ? "е получена. Благодарим Ви!"
                  : order.status === "shipped"
                    ? "е изпратена с куриер."
                    : pickup
                      ? order.readyAt
                        ? "е в магазина и Ви чака."
                        : "е записана. Ще Ви пишем, когато продуктите пристигнат."
                      : order.readyAt
                        ? "ще бъде изпратена с куриер на посочените от Вас данни."
                        : "е записана за доставка с куриер. Изпращаме я, щом продуктите пристигнат."}
            </>
          ) : unpaid ? (
            <>
              Поръчка <strong className="text-lime">{order.number}</strong> е записана и чака плащане с карта.
            </>
          ) : progress ? (
            <>
              Поръчка <strong className="text-lime">{order.number}</strong> {progress}
            </>
          ) : (
            <>
              Поръчка <strong className="text-lime">{order.number}</strong> е {paid ? "платена и " : ""}приета.{order.phone ? ` Ще ти се обадим на ${order.phone} за потвърждение.` : ""}
            </>
          )}
        </p>
      </div>

      {!unpaid && (!fromGroup || cancelled || order.trackingNumber) && (
        <div className="mt-6 rounded-tile bg-paper p-6 shadow-soft sm:p-8">
          <h2 className="font-display text-lg font-semibold">Статус на поръчката</h2>
          {cancelled ? (
            <p className="mt-2 text-ink-soft">
              Поръчката е отказана и няма да бъде изпратена.
              {paid &&
                (order.refundedAt
                  ? ` Сумата ${formatPrice(order.total - order.dueOnDelivery)} е върната по картата на ${formatDate(order.refundedAt)}. Банката я показва до няколко работни дни.`
                  : ` Платената сума ${formatPrice(order.total - order.dueOnDelivery)} се връща по картата. Обади ни се, ако не я получиш до няколко дни.`)}
            </p>
          ) : (
            // An order from the Facebook group follows its own steps, told in the text above.
            !fromGroup && <OrderProgress status={order.status} pickup={pickup} />
          )}
          {order.trackingNumber && !cancelled && (
            <div className="mt-5 rounded-2xl bg-sand p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 font-semibold">
                  <Truck className="h-4 w-4 text-forest" aria-hidden />
                  {order.shipmentStatus ?? "Пратката е подготвена"}
                </p>
                {order.courier === "econt" || order.courier === "boxnow" ? (
                  <a
                    href={order.courier === "econt" ? econtTrackingUrl(order.trackingNumber) : boxnowTrackingUrl(order.trackingNumber)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-forest underline underline-offset-2"
                  >
                    Проследи пратка № {order.trackingNumber}
                  </a>
                ) : (
                  <span className="text-ink-soft">Товарителница № {order.trackingNumber}</span>
                )}
              </div>
              <TrackingTimeline events={parseEvents(order.trackingEvents).slice(-4)} />
            </div>
          )}
        </div>
      )}

      {unpaid && (
        <div className="mt-6 rounded-tile border border-line bg-paper p-6 shadow-soft sm:p-8">
          {plashtane === "uspeshno" ? (
            <p role="status" className="flex items-center gap-2 font-medium">
              <Loader2 className="h-5 w-5 animate-spin text-forest" aria-hidden />
              Плащането се потвърждава… Обнови страницата след малко.
            </p>
          ) : (
            <>
              <h2 className="font-display text-lg font-semibold">Плащането не е завършено</h2>
              <p className="mt-1 text-ink-soft">
                {plashtane === "greshka"
                  ? "Страницата за плащане не можа да се отвори. Опитай отново или ни се обади."
                  : plashtane === "cena"
                    ? "Цената на доставката току-що се промени. Виж новата сума и избери отново."
                    : plashtane === "opitai"
                      ? "Не успяхме да сменим начина на плащане. Опитай отново след малко или ни се обади."
                      : cashToo
                        ? `Плати с карта или избери да платиш ${pickup ? "в магазина" : "при доставка"}, за да подготвим поръчката.`
                        : order.delivery === "box"
                          ? "Плати с карта, за да подготвим поръчката. До автомат се изпращат само платени поръчки."
                          : "Плати с карта, за да подготвим поръчката."}{" "}
                {order.status === "new" && `Ако не я довършиш до ${PAY_DEADLINE_HOURS} часа от поръчването, се отказва автоматично.`}
              </p>
              <div className="mt-5 grid max-w-md gap-3">
                <form action={payOrder.bind(null, order.number)}>
                  <button type="submit" className={`${btn.primary} w-full`}>
                    <CreditCard className="h-5 w-5" aria-hidden />
                    Плати с карта {formatPrice(order.total)}
                  </button>
                </form>
                {cashToo && (
                  <Suspense fallback={<div className="h-12 animate-pulse rounded-full bg-sand" aria-hidden />}>
                    <CashOption order={order} />
                  </Suspense>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {pushConfigured() && order.status !== "cancelled" && order.status !== "delivered" && (
        <PushToggle publicKey={vapidPublicKey()} orderNumber={order.number} className="mt-6" />
      )}

      {partlyHere && supply && (
        <div className="mt-6 rounded-tile bg-[#cdebd3] p-6 text-[#0f3d26] sm:p-8">
          <h2 className="font-display text-lg font-semibold">Част от продуктите пристигнаха</h2>
          <p className="mt-1">
            {supply.arrived} от {supply.total} бр вече са в магазина (отбелязани са по-долу).{" "}
            {pickup ? "Ако искате, минете да ги вземете сега, а останалите ще Ви чакат. Иначе ще Ви пишем, когато пристигне всичко." : "Ще изпратим поръчката, когато пристигне всичко."}
          </p>
        </div>
      )}

      <div className="mt-6 rounded-tile bg-paper p-6 shadow-soft sm:p-8">
        <h2 className="font-display text-lg font-semibold">Детайли</h2>
        {merged.length > 0 && (
          <p className="mt-1 text-ink-soft">
            {fromGroup ? "Тук са и продуктите Ви" : "Тук са и продуктите ти"} от {merged.length === 1 ? "поръчка" : "поръчки"} <strong className="text-ink">{merged.map((m) => m.number).join(", ")}</strong>. Пътуват заедно.
          </p>
        )}
        <ul className="mt-4 divide-y divide-line">
          {order.items.map((i) => (
            <li key={i.id} className="flex justify-between gap-4 py-3 text-[0.95rem]">
              <span>
                {lineName(i.name, i.color)} <span className="text-ink-soft">× {i.qty}</span>
                {i.deliveryTime && !showSupply && <span className="block text-sm text-ink-soft">Срок за доставка: {i.deliveryTime}</span>}
                {showSupply && (
                  <span className="mt-1 block">
                    <SupplyBadge state={supplyOf(i)} forCustomer />
                  </span>
                )}
              </span>
              <span className="font-medium tabular-nums">{formatPrice(i.price * i.qty)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-2 space-y-2 border-t border-line pt-4 text-[0.95rem]">
          <div className="flex justify-between">
            <dt className="text-ink-soft">Доставка · {delivery?.label.toLowerCase() ?? order.delivery}</dt>
            <dd className="font-medium tabular-nums">{order.shipping === 0 ? "Безплатно" : formatPrice(order.shipping)}</dd>
          </div>
          {order.discount > 0 && (
            <div className="flex justify-between text-forest">
              <dt>Отстъпка с {order.pointsUsed} точки</dt>
              <dd className="font-semibold tabular-nums">−{formatPrice(order.discount)}</dd>
            </div>
          )}
          <div className="flex justify-between text-lg">
            <dt className="font-semibold">
              {order.payment === "card"
                ? order.dueOnDelivery > 0
                  ? "Общо"
                  : paid
                    ? "Общо (платено с карта)"
                    : "Общо (плащане с карта)"
                : pickup
                  ? "Общо (плащане в магазина)"
                  : "Общо (наложен платеж)"}
            </dt>
            <dd className="font-bold tabular-nums">{formatPrice(order.total)}</dd>
          </div>
          {order.dueOnDelivery > 0 && (
            <>
              <div className="flex justify-between">
                <dt className="text-ink-soft">Платено с карта</dt>
                <dd className="font-medium tabular-nums">{formatPrice(order.total - order.dueOnDelivery)}</dd>
              </div>
              {!cancelled && (
                <div className="flex justify-between font-semibold">
                  <dt>Остава при получаване</dt>
                  <dd className="tabular-nums">{formatPrice(order.dueOnDelivery)}</dd>
                </div>
              )}
            </>
          )}
        </dl>
        {pickup ? (
          <StoreLocation className="mt-5" />
        ) : (
          <div className="mt-5 rounded-2xl bg-sand p-4 text-sm space-y-1">
            <div className="flex items-center gap-2 font-medium text-ink">
              <span>
                {order.delivery === "box"
                  ? "Доставка до автомат: "
                  : order.delivery === "office"
                  ? "Доставка до офис: "
                  : "Доставка до адрес: "}
                <strong>
                  {courierName(order.courier) ?? "Куриер"}
                </strong>
              </span>
              {order.officeCode && (
                <span className="rounded bg-paper px-1.5 py-0.5 text-xs font-semibold text-ink-soft">
                  Код #{order.officeCode}
                </span>
              )}
            </div>
            {order.officeName && <p className="font-semibold text-ink">{order.officeName}</p>}
            <p className="text-ink-soft">
              {order.city}, {order.address}
            </p>
          </div>
        )}
      </div>

      {deliveryNow && <OrderDeliveryChoice key={`${order.delivery}-${order.officeCode ?? ""}`} number={order.number} now={deliveryNow} />}

      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link href="/" className={btn.primary}>
          Продължи с пазаруването
        </Link>
        <a href={site.phoneHref} className={btn.ghost}>
          Въпроси? {site.phone}
        </a>
      </div>
    </div>
  );
}

export default function Page({ params, searchParams }: Props) {
  return (
    <div className="container-shop pt-8 sm:pt-12">
      <Suspense fallback={<div className="mx-auto h-96 max-w-2xl animate-pulse rounded-tile bg-sand" aria-hidden />}>
        <Confirmation params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
