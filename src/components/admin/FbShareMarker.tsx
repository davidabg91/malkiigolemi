/**
 * Tells the browser extension (extension/site.js watches for this element) that products wait to go up in the
 * Facebook group, so it posts now instead of at its next check. `stamp` is the newest waiting post: the extension is
 * nudged again whenever it changes. Shows nothing.
 */
export function FbShareMarker({ stamp }: { stamp: number | null }) {
  return stamp ? <span id="fb-extension-share" data-stamp={stamp} hidden /> : null;
}

/** The same nudge from the browser, right after a button put a product in line. */
export function nudgeFbExtension(stamp: string | number) {
  document.getElementById("fb-extension-share-now")?.remove();
  const mark = document.createElement("span");
  mark.id = "fb-extension-share-now";
  mark.hidden = true;
  mark.dataset.stamp = String(stamp);
  document.body.append(mark);
}
