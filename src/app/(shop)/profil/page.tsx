import { and, desc, eq, ne } from "drizzle-orm";
import { Package, Star, Truck, Undo2, XCircle } from "lucide-react";
import type { Metadata } from "next";
import { after } from "next/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CancelOrderButton } from "@/components/account/CancelOrderButton";
import { TrackingTimeline } from "@/components/TrackingTimeline";
import { OrderProgress } from "@/components/account/OrderProgress";
import { ReorderButton } from "@/components/account/Reorder";
import { ProductVisual } from "@/components/product/PackShot";
import { PushToggle } from "@/components/PushToggle";
import { StatusPill } from "@/components/StatusPill";
import { isAwaitingPayment, shownStatus } from "@/lib/stripe";
import { btn } from "@/components/ui";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { boxnowTrackingUrl } from "@/lib/boxnow";
import { econtTrackingUrl, parseEvents } from "@/lib/econt";
import { formatDate, formatPrice } from "@/lib/format";
import { pushConfigured, vapidPublicKey } from "@/lib/push";
import { syncShipmentsIfStale } from "@/lib/shipments";
import { withdrawalOpen } from "@/lib/withdrawals";
import { DELIVERY_METHODS } from "@/lib/site";
import { ColorTag } from "@/components/product/ColorTag";

export const metadata: Metadata = { title: "Моите поръчки", robots: { index: false } };

async function Orders() {
  const session = await getSession();
  if (!session) redirect("/vhod?next=/profil");
  after(() => syncShipmentsIfStale());

  const list = await db.query.orders.findMany({
    // An order put into another one is seen there, with its products.
    where: and(eq(orders.userId, session.uid), ne(orders.status, "merged")),
    orderBy: desc(orders.createdAt),
    with: {
      items: {
        with: {
          product: {
            with: { brand: true },
          },
        },
      },
    },
    limit: 50,
  });

  const alerts = (
    <>
      {pushConfigured() && <PushToggle publicKey={vapidPublicKey()} className="mb-6" />}
    </>
  );

  if (list.length === 0) {
    return (
      <>
        {alerts}
        <div className="flex flex-col items-center rounded-tile bg-paper px-6 py-16 text-center shadow-soft">
          <span className="grid h-16 w-16 place-items-center rounded-full bg-lime">
            <Package className="h-7 w-7" strokeWidth={1.5} aria-hidden />
          </span>
          <p className="mt-5 font-display text-lg font-semibold">Още нямаш поръчки</p>
          <p className="mt-2 text-ink-soft">Когато поръчаш, ще виждаш статуса тук и ще можеш да поръчаш същото с един клик.</p>
          <Link href="/produkti" className={`${btn.primary} mt-6`}>
            Към продуктите
          </Link>
        </div>
      </>
    );
  }

  return (
    <>
      {alerts}
      <ul className="space-y-6">
        {list.map((o) => {
          const pickup = o.delivery === "store";
          const method = DELIVERY_METHODS.find((d) => d.id === o.delivery);
          const canCancel = o.status === "new" || o.status === "confirmed";
          const canWithdraw = withdrawalOpen(o);

          return (
            <li key={o.id} className="rounded-card bg-paper p-5 shadow-soft sm:p-6 border border-line/60">
              {/* Header */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-ink text-base">{o.number}</p>
                  <p className="text-sm text-ink-soft">{formatDate(o.createdAt)}</p>
                </div>
                <StatusPill status={shownStatus(o)} delivery={o.delivery} />
              </div>

              {/* Tracking / Progress */}
              {o.status === "cancelled" ? (
                <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50/80 p-3.5 text-xs sm:text-sm text-red-900">
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  <div>
                    <p className="font-semibold text-red-950">Поръчката е отказана</p>
                    <p className="mt-0.5 text-red-800">
                      Тази поръчка е анулирана.
                    </p>
                  </div>
                </div>
              ) : isAwaitingPayment(o) ? (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-sand/50 p-3.5 text-sm">
                  <p>Плащането с карта не е завършено и още не подготвяме поръчката.</p>
                  <Link href={`/porachka/${o.number}`} className={btn.smPrimary}>
                    Довърши поръчката
                  </Link>
                </div>
              ) : (
                <OrderProgress status={o.status} pickup={pickup} />
              )}

              {/* The courier's own tracking, once the shop has made the waybill */}
              {o.trackingNumber && o.status !== "cancelled" && (
                <div className="mt-4 rounded-xl border border-line/60 bg-sand/30 p-3.5 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="flex items-center gap-2 font-semibold">
                      <Truck className="h-4 w-4 text-forest" aria-hidden />
                      {o.shipmentStatus ?? "Пратката е подготвена"}
                    </p>
                    {o.courier === "econt" ? (
                      <a href={econtTrackingUrl(o.trackingNumber)} target="_blank" rel="noopener noreferrer" className="font-mono text-xs font-semibold text-forest hover:underline">
                        Еконт № {o.trackingNumber} ↗
                      </a>
                    ) : o.courier === "boxnow" ? (
                      <a href={boxnowTrackingUrl(o.trackingNumber)} target="_blank" rel="noopener noreferrer" className="font-mono text-xs font-semibold text-forest hover:underline">
                        BOX NOW № {o.trackingNumber} ↗
                      </a>
                    ) : (
                      <span className="font-mono text-xs text-ink-soft">№ {o.trackingNumber}</span>
                    )}
                  </div>
                  <TrackingTimeline events={parseEvents(o.trackingEvents).slice(-4)} />
                </div>
              )}

              {/* Order Items with visual thumbnails */}
              <div className="mt-5 border-t border-line pt-4">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                  Поръчани продукти ({o.items.reduce((sum, item) => sum + item.qty, 0)})
                </p>
                <ul className="divide-y divide-line/60 rounded-2xl border border-line/60 bg-sand/20 p-2 sm:p-3">
                  {o.items.map((i) => {
                    const p = i.product;
                    const visualData = p
                      ? {
                          name: i.name,
                          image: p.image,
                          pack: p.pack,
                          color: p.color,
                          brand: p.brand?.name ?? null,
                        }
                      : {
                          name: i.name,
                          image: null,
                          pack: "box",
                          color: "#6b7280",
                          brand: null,
                        };

                    const productHref = p?.slug ? `/produkt/${p.slug}` : null;

                    return (
                      <li key={i.id} className="flex items-center gap-3.5 py-2.5 first:pt-1 last:pb-1 sm:gap-4">
                        {productHref ? (
                          <Link
                            href={productHref}
                            className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-paper p-1 shadow-xs transition hover:scale-105 sm:h-20 sm:w-20"
                          >
                            <ProductVisual product={visualData} size={96} className="h-full w-full object-contain" />
                          </Link>
                        ) : (
                          <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-paper p-1 shadow-xs sm:h-20 sm:w-20">
                            <ProductVisual product={visualData} size={96} className="h-full w-full object-contain" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          {productHref ? (
                            <Link
                              href={productHref}
                              className="line-clamp-2 text-sm font-medium leading-snug text-ink transition hover:text-forest sm:text-base"
                            >
                              {i.name}
                            </Link>
                          ) : (
                            <p className="line-clamp-2 text-sm font-medium leading-snug text-ink sm:text-base">
                              {i.name}
                            </p>
                          )}
                          {i.color && <ColorTag name={i.color} className="mt-1" />}
                          {i.deliveryTime && <p className="mt-1 text-xs font-medium text-ink">Срок за доставка: {i.deliveryTime}</p>}

                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-soft">
                            {p?.brand?.name && <span>{p.brand.name}</span>}
                            {p?.brand?.name && <span>·</span>}
                            <span>Арт. № {i.sku}</span>
                            {p?.unit && (
                              <>
                                <span>·</span>
                                <span>Мярка: {p.unit}</span>
                              </>
                            )}
                          </div>

                          <div className="mt-1 flex items-center text-xs text-ink-soft sm:text-sm">
                            <span>
                              {formatPrice(i.price)} {p?.unit ? `/${p.unit}` : ""} × {i.qty} бр.
                            </span>
                            {o.status === "delivered" && productHref && (
                              <Link href={`${productHref}#otzivi`} className="ml-3 inline-flex items-center gap-1 font-semibold text-forest hover:underline">
                                <Star className="h-3.5 w-3.5" aria-hidden />
                                Оцени
                              </Link>
                            )}
                          </div>
                        </div>

                        <div className="shrink-0 pl-2 text-right">
                          <span className="block text-sm font-bold tabular-nums text-ink sm:text-base">
                            {formatPrice(i.price * i.qty)}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* Delivery address info */}
              <p className="mt-3 text-sm text-ink-soft">
                {method?.label ?? o.delivery}
                {pickup ? "" : ` · ${o.city}, ${o.address}`}
              </p>

              {/* Footer with actions */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                <div>
                  <p className="text-xs text-ink-soft">Крайна сума</p>
                  <p className="text-base font-bold text-ink sm:text-lg">
                    <span className="tabular-nums">{formatPrice(o.total)}</span>
                    <span className="ml-1.5 text-xs font-normal text-ink-soft">
                      (вкл. {o.shipping === 0 ? "безплатна доставка" : `доставка ${formatPrice(o.shipping)}`}
                      {o.discount > 0 ? `, −${formatPrice(o.discount)} с точки` : ""})
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canCancel && <CancelOrderButton orderId={o.id} orderNumber={o.number} />}
                  {canWithdraw && (
                    <Link href={`/otkaz?poruchka=${encodeURIComponent(o.number)}`} className={btn.sm}>
                      <Undo2 className="h-4 w-4" aria-hidden />
                      Откажете се от договора тук
                    </Link>
                  )}
                  <ReorderButton orderId={o.id} />
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export default function Page() {
  return (
    <section aria-labelledby="orders-heading">
      <h2 id="orders-heading" className="mb-4 font-display text-xl font-semibold">
        Моите поръчки
      </h2>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-tile bg-sand" aria-hidden />}>
        <Orders />
      </Suspense>
    </section>
  );
}
