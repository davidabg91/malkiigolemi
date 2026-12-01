import { eq } from "drizzle-orm";
import { db } from "@/db";
import { fbShares, products } from "@/db/schema";
import { isFbExtensionRequest } from "@/lib/fb-ingest";
import { postPhotoResponse } from "@/lib/post-photo";

/** The photo of a post the extension puts up in the group (see lib/post-photo.ts). */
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
  return postPhotoResponse(row);
}
