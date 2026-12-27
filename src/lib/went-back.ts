/** Whether the page on screen was reached with Back or Forward, and the person has not touched it since. */
let back = false;

export const wentBack = () => back;

/** Starts watching for Back and Forward; returns what stops it. */
export function watchBack() {
  const onPop = () => {
    back = true;
  };
  // From the first touch on, where the page stands is up to the person.
  const onTouch = () => {
    back = false;
  };
  const touches = ["pointerdown", "touchstart", "wheel", "keydown"] as const;
  window.addEventListener("popstate", onPop);
  for (const type of touches) window.addEventListener(type, onTouch, { passive: true, capture: true });
  return () => {
    window.removeEventListener("popstate", onPop);
    for (const type of touches) window.removeEventListener(type, onTouch, { capture: true });
  };
}
