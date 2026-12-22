import { getImageProps } from "next/image";

const BLOB_URL = /^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\//;

/** How wide a product card's photo is drawn: two columns on a phone, about 300 px on anything bigger. */
export const CARD_SIZES = "(min-width: 768px) 300px, 50vw";

/**
 * `src`/`srcSet` for a plain <img> that keeps its own CSS sizing but downloads a resized WebP
 * instead of the original file (a 1 MB PNG becomes a few dozen KB). `width` is roughly how wide
 * the image is drawn, in CSS pixels; screens with a higher pixel density get the 2x version.
 *
 * With `sizes` (how wide it is drawn on which screen, as in the HTML attribute) the browser picks the copy
 * itself, counting the screen's density. Give it to anything bigger than a thumbnail: "2x of 640" is a 1920 px
 * file, five times what a phone needs.
 *
 * Works for anything in /public, admin uploads and Vercel Blob. Other URLs are returned untouched.
 */
export function optimizedImage(src: string, width: number, sizes?: string): { src: string; srcSet?: string; sizes?: string } {
  if (!(src.startsWith("/") || BLOB_URL.test(src))) return { src };
  const image = { src, alt: "", width, height: width, quality: 90 };
  const { props } = getImageProps(image);
  if (!sizes) return { src: props.src, srcSet: props.srcSet };
  // `src` stays the copy for `width`: with `sizes` Next would put its biggest one there.
  return { src: props.src, srcSet: getImageProps({ ...image, sizes }).props.srcSet, sizes };
}
