import { eq } from "drizzle-orm";
import { db } from "@/db";
import { products } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { postPhotoResponse } from "@/lib/post-photo";

/**
 * A product's picture for a post in the Facebook group made from the admin's phone (PhonePost): the phone hands it to
 * its share sheet together with the text. Only for a signed-in admin.
 */
export async function GET(_request: Request, { params }: RouteContext<"/api/admin/post-photo/[id]">) {
  if ((await getSession())?.role !== "admin") return new Response(null, { status: 404 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return new Response(null, { status: 404 });
  const [row] = await db.select({ image: products.image, slug: products.slug }).from(products).where(eq(products.id, id)).limit(1);
  if (!row) return new Response(null, { status: 404 });
  return postPhotoResponse(row);
}
