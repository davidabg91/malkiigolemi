import { ExternalLink } from "lucide-react";
import Link from "next/link";
import type { FbShare } from "@/db/schema";
import { formatTimestamp } from "@/lib/format";
import { fbShareProblem } from "@/lib/fb-share";
import { FbShareRowButton } from "./FbShareForm";

const STATUS: Record<FbShare["status"], { label: string; tone: string }> = {
  pending: { label: "Чака разширението", tone: "bg-sun/50 text-ink" },
  posting: { label: "Публикува се сега", tone: "bg-sky-100 text-sky-900" },
  posted: { label: "Публикуван", tone: "bg-lime/60 text-ink" },
  failed: { label: "Не се получи", tone: "bg-tomato/15 text-tomato" },
  cancelled: { label: "Отказан", tone: "bg-sand text-ink-soft" },
};

/** Posts of products in the Facebook group, as a list: what each is waiting for or how it went. */
export function FbShareList({ rows }: { rows: { share: FbShare; product?: { id: number; name: string } }[] }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map(({ share, product }) => {
        const s = STATUS[share.status];
        return (
          <li key={share.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-3 text-sm">
            <div className="min-w-0">
              {product && (
                <Link href={`/admin/produkti/${product.id}#facebook`} className="mr-2 font-semibold hover:underline">
                  {product.name}
                </Link>
              )}
              <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.tone}`}>{s.label}</span>
              <span className="ml-2 text-xs text-ink-soft">
                {share.status === "posted" && share.postedAt ? formatTimestamp(share.postedAt) : `добавен ${formatTimestamp(share.createdAt)}`}
                {share.auto && " · сам, при създаването"}
              </span>
              {share.status === "failed" && <p className="mt-1 text-xs font-medium text-tomato">{fbShareProblem(share.error)}</p>}
            </div>
            <div className="flex items-center gap-3">
              {share.postUrl && (
                <a href={share.postUrl} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-xs font-semibold text-forest hover:underline">
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                  Отвори поста
                </a>
              )}
              {share.status === "pending" && <FbShareRowButton id={share.id} kind="cancel" />}
              {share.status === "failed" && <FbShareRowButton id={share.id} kind="retry" />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
