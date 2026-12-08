import {  } from "lucide-react";
import { FacebookIcon } from "@/components/ui";
import Link from "next/link";
import { extensionCanShare, FB_SHARE_EXTENSION, FB_SHARE_LIMITS, productFbShares, shareProduct, shareText } from "@/lib/fb-share";
import { getFbExtensionState } from "@/lib/fb-monitor";
import { FbShareForm } from "./FbShareForm";
import { FbShareList } from "./FbShareList";
import { FbShareMarker } from "./FbShareMarker";

/** On a product's page in the admin: its post in the Facebook group, and how earlier ones went. */
export async function FbSharePanel({ productId }: { productId: number }) {
  const [product, shares, state] = await Promise.all([shareProduct(productId), productFbShares(productId), getFbExtensionState()]);
  if (!product) return null;
  const pending = shares.find((s) => s.status === "pending")?.id ?? null;
  const oldExtension = state && !extensionCanShare(state.version);

  return (
    <section id="facebook" className="mt-6 scroll-mt-24 rounded-card bg-paper p-5 shadow-soft sm:p-6" aria-labelledby="fb-share-title">
      <FbShareMarker stamp={pending} />
      <h2 id="fb-share-title" className="flex items-center gap-2 font-display text-lg font-semibold">
        <FacebookIcon className="h-5 w-5 text-forest" />
        Пост в групата във Facebook
      </h2>
      <p className="mt-1 max-w-3xl text-sm text-ink-soft">
        Разширението в Chrome пуска пост в групата с този текст и снимката на продукта, от профила, с който е влязъл този Chrome във Facebook. Линкът в поста свързва коментарите
        с продукта, така че поръчките от тях влизат сами.
      </p>

      {!product.active && (
        <p className="mt-3 rounded-2xl bg-sun/40 px-4 py-3 text-sm font-medium">Обявата е скрита от клиенти. Покажи я в магазина, за да може да се публикува.</p>
      )}
      {oldExtension && (
        <p className="mt-3 rounded-2xl bg-sun/40 px-4 py-3 text-sm font-medium">
          Разширението е версия {state.version}. Постове пуска версия {FB_SHARE_EXTENSION} и по-нова:{" "}
          <Link href="/admin/facebook?tab=settings#razshirenie" className="font-semibold text-forest underline">
            изтегли новата
          </Link>
          .
        </p>
      )}

      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <FbShareForm productId={productId} name={product.name} text={shareText(product)} canPost={product.active} />
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Досега</h3>
          {shares.length > 0 ? (
            <FbShareList rows={shares.map((share) => ({ share }))} />
          ) : (
            <p className="mt-2 text-sm text-ink-soft">Продуктът още не е публикуван оттук.</p>
          )}
          <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-ink-soft">
            <li>Между два поста разширението изчаква поне {FB_SHARE_LIMITS.gapMinutes} минути, за да не ги приеме Facebook за спам.</li>
            <li>Пост, който чака повече от {FB_SHARE_LIMITS.maxWaitHours} часа (Chrome с разширението е затворен), се отказва сам.</li>
          </ul>
        </div>
      </div>
    </section>
  );
}
