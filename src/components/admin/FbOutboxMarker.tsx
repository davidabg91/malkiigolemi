/**
 * Tells the browser extension (extension/site.js watches for this element) that messages for Facebook customers
 * are waiting, so it sends them at once instead of at its next check. `stamp` changes with every press of a button that
 * asks for messages: the element is then a new one, and the extension is told again. Shows nothing.
 */
export function FbOutboxMarker({ pending, stamp }: { pending: number; stamp: number | null }) {
  return pending > 0 ? <span key={stamp ?? 0} id="fb-extension-outbox" data-pending={pending} data-stamp={stamp ?? 0} hidden /> : null;
}
