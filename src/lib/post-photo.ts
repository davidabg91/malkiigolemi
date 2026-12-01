import "server-only";
import ShareCard from "@/app/(shop)/produkt/[slug]/opengraph-image";
import { productPhotoJpeg } from "./images";

/**
 * The picture of a product's post in the Facebook group: its own photo as a JPEG (Facebook takes it whatever the shop
 * stores), or, for a product without one, its share card. Used by the extension and by the admin's phone.
 */
export async function postPhotoResponse(p: { image: string | null; slug: string }) {
  const headers = { "Cache-Control": "private, no-store" };
  const jpeg = p.image ? await productPhotoJpeg(p.image) : null;
  if (jpeg) return new Response(new Uint8Array(jpeg), { headers: { ...headers, "Content-Type": "image/jpeg" } });
  const card = await ShareCard({ params: Promise.resolve({ slug: p.slug }) });
  return new Response(await card.arrayBuffer(), { headers: { ...headers, "Content-Type": "image/png" } });
}
