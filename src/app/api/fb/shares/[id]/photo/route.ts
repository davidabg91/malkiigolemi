import { eq } from "drizzle-orm";
import ShareCard from "@/app/(shop)/produkt/[slug]/opengraph-image";
import { db } from "@/db";
import { fbShares, products } from "@/db/schema";
import { isFbExtensionRequest } from "@/lib/fb-ingest";
import { productPhotoJpeg } from "@/lib/images";

/**
 * The photo of a post the extension puts up in the group: the product's own photo as a JPEG (Facebook takes it
 * whatever the shop stores), or, for a product without one, its share card (the picture a shared link shows).
 */
export async function GET(request: Request, { params }: RouteContext<"/api/fb/shares/[id]/photo">) {
  if (!isFbExtensionRequest(request)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return Response.json({ ok: false, error: "not found" }, { status: 404 });
  const [row] = await db
    .select({ image: products.image, slug: products.slug })
    .from(fbShares)
    .innerJoin(products, eq(products.id, fbShares.productId))
    .where(eq(fbShares.id, id))
    .limit(1);
  if (!row) return Response.json({ ok: false, error: "not found" }, { status: 404 });

  const headers = { "Cache-Control": "private, no-store" };
  const jpeg = row.image ? await productPhotoJpeg(row.image) : null;
  if (jpeg) return new Response(new Uint8Array(jpeg), { headers: { ...headers, "Content-Type": "image/jpeg" } });
  // Drawn here: the card's own address carries a suffix Next adds at build time.
  const card = await ShareCard({ params: Promise.resolve({ slug: row.slug }) });
  return new Response(await card.arrayBuffer(), { headers: { ...headers, "Content-Type": "image/png" } });
}
