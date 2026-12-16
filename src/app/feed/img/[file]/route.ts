import sharp from "sharp";
import { getSeoCatalog, productImageUrl } from "@/lib/seo";

/**
 * A product's photo as JPEG, for the Meta catalogue (feed/facebook.xml): Meta does not take the WebP photos the
 * shop keeps. /feed/img/123.jpg is product 123's photo, at most 1200 px on its longer side.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const id = Number(file.replace(/\.jpe?g$/i, ""));
  const product = Number.isInteger(id) ? (await getSeoCatalog()).find((p) => p.id === id) : undefined;
  if (!product?.image) return new Response("Not found", { status: 404 });

  const source = await fetch(productImageUrl(product)).catch(() => null);
  if (!source?.ok) return new Response("Not found", { status: 404 });
  const jpeg = await sharp(Buffer.from(await source.arrayBuffer()))
    .rotate()
    .resize(1200, 1200, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 85, mozjpeg: true })
    .toBuffer();
  return new Response(new Uint8Array(jpeg), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400, s-maxage=2592000" },
  });
}
