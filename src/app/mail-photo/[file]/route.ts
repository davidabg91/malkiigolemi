import { eq } from "drizzle-orm";
import { db } from "@/db";
import { products } from "@/db/schema";
import { productMailJpeg, productThumbJpeg, type MailPhotoShape } from "@/lib/images";

/**
 * A product's picture for the e-mails: /mail-photo/123.jpg, small and square, for the lines of an order, and
 * /mail-photo/123-card.jpg and 123-hero.jpg for the weekly letter. A JPEG, because Outlook shows no WebP
 * (the kind the shop keeps). It stays for a product no longer on sale, so that old letters keep their pictures.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const [, number, shape] = /^(\d{1,9})(?:-(card|hero))?\.jpg$/.exec(file) ?? [];
  const id = Number(number);
  const [product] = id ? await db.select({ image: products.image }).from(products).where(eq(products.id, id)).limit(1) : [];
  const jpeg = product?.image ? await (shape ? productMailJpeg(product.image, shape as MailPhotoShape) : productThumbJpeg(product.image)) : null;
  if (!jpeg) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(jpeg), {
    // The address carries a mark of the photo (?v=…, see lib/order-mail.ts), so a new photo is a new address.
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=2592000, s-maxage=2592000" },
  });
}
