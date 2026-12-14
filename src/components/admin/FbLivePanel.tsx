import { fbGoStamp, fbLiveState } from "@/lib/fb-live";
import extension from "../../../extension/manifest.json";
import { FbLive } from "./FbLive";
import { FbOutboxMarker } from "./FbOutboxMarker";

/**
 * „Какво прави ботът сега“ for a page from which messages to customers are asked for. It also carries the sign that makes
 * the extension in this very Chrome start at once, without waiting for its next look at the site.
 */
export async function FbLivePanel() {
  const [live, stamp] = await Promise.all([fbLiveState(), fbGoStamp()]);
  return (
    <>
      <FbOutboxMarker pending={live.waiting} stamp={stamp} />
      <FbLive initial={live} latest={extension.version} />
    </>
  );
}
