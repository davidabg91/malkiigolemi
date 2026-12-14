/*
 * Runs on the shop's pages (the admin panel is reached without a reload, so it cannot be matched by address).
 * Админ → От Facebook carries the key the extension needs
 * (an element with id "fb-extension-key"); this hands it to the extension and tells the page it is connected.
 * A page that knows of messages waiting for Facebook customers carries an element with id "fb-extension-outbox";
 * seeing it, the extension sends them now instead of at its next check. "fb-extension-share" does the same for
 * products waiting to go up as posts in the group.
 * „Разширението в Chrome“ on that page fires the event "fb-extension-open-extensions": a web page may not open
 * chrome://extensions itself, so the extension opens it.
 */
(() => {
  const tell = (message, done) => {
    try {
      chrome.runtime.sendMessage(message, (reply) => {
        if (!chrome.runtime.lastError && reply?.ok) done?.(reply);
      });
    } catch {
      // The extension was reloaded while this page stayed open; a refresh of the page connects it.
    }
  };

  const toldShare = {};
  let toldOutbox = null;

  function look() {
    const key = document.getElementById("fb-extension-key");
    if (key && !key.dataset.connected && !key.dataset.asked) {
      key.dataset.asked = "1";
      tell({ type: "connect", api: location.origin, token: key.dataset.key }, (reply) => {
        key.dataset.connected = reply.version;
        window.dispatchEvent(new Event("fb-extension-connected"));
      });
    }
    const outbox = document.getElementById("fb-extension-outbox");
    if (outbox && (outbox.dataset.stamp ?? "") !== toldOutbox) {
      // A new stamp for every press of a button that asks for messages: told again each time.
      toldOutbox = outbox.dataset.stamp ?? "";
      tell({ type: "outbox" });
    }
    // Products wait to go up in the group ("fb-extension-share" on the page, "-now" right after a button press):
    // told once for every new stamp.
    for (const id of ["fb-extension-share", "fb-extension-share-now"]) {
      const share = document.getElementById(id);
      if (share && share.dataset.stamp && share.dataset.stamp !== toldShare[id]) {
        toldShare[id] = share.dataset.stamp;
        tell({ type: "share" });
      }
    }
  }
  window.addEventListener("fb-extension-open-extensions", () => tell({ type: "openExtensions" }));
  // The admin panel changes pages without reloading, so watch for the elements to appear.
  new MutationObserver(look).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-stamp"] });
  look();
})();
