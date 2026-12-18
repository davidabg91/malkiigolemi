import { eq } from "drizzle-orm";
import { db } from "@/db";
import { products } from "@/db/schema";
import { productThumbJpeg } from "@/lib/images";

/**
 * A product's small square picture for the e-mails: /mail-photo/123.jpg. A JPEG, because Outlook shows no WebP
 * (the kind the shop keeps). It stays for a product no longer on sale, so that old letters keep their pictures.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const id = Number(/^(\d{1,9})\.jpg$/.exec(file)?.[1]);
  const [product] = id ? await db.select({ image: products.image }).from(products).where(eq(products.id, id)).limit(1) : [];
  const jpeg = product?.image ? await productThumbJpeg(product.image) : null;
  if (!jpeg) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(jpeg), {
    // The address carries a mark of the photo (?v=…, see lib/order-mail.ts), so a new photo is a new address.
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=2592000, s-maxage=2592000" },
  });
}
