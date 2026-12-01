/*
 * Runs in Facebook's own world (the other scripts of the extension live apart from the page's scripts).
 * scrape.js marks a writing field and asks, with an "mg-fb-type" event, for text to be pasted into it. A paste
 * made here reaches Facebook's editor exactly the way a person's paste does, lines and all.
 * It only ever touches the field scrape.js marked, and only puts the caret at its end and pastes. The same way,
 * "mg-fb-attach" puts a photo into the file field of the box for a new post that scrape.js marked.
 */
(() => {
  window.addEventListener("mg-fb-type", (event) => {
    let job;
    try {
      job = JSON.parse(event.detail);
    } catch {
      return;
    }
    if (typeof job?.token !== "string" || !/^[a-z0-9]{4,20}$/.test(job.token) || typeof job.words !== "string") return;
    const box = document.querySelector(`[data-mg-type="${job.token}"]`);
    if (!box) return;
    box.removeAttribute("data-mg-type");
    box.focus();
    const selection = getSelection();
    selection.selectAllChildren(box);
    selection.collapseToEnd();
    const data = new DataTransfer();
    data.setData("text/plain", job.words);
    box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });

  // scrape.js marks the file field of the box for a new post in the group and hands over the product's photo:
  // it is put in the field the way a picked file arrives. Only the marked field is touched.
  window.addEventListener("mg-fb-attach", (event) => {
    let job;
    try {
      job = JSON.parse(event.detail);
    } catch {
      return;
    }
    if (typeof job?.token !== "string" || !/^[a-z0-9]{4,20}$/.test(job.token) || typeof job.data !== "string" || !/^image\/(jpeg|png|webp|gif)$/.test(job.type ?? "")) return;
    const input = document.querySelector(`input[type="file"][data-mg-attach="${job.token}"]`);
    if (!input) return;
    input.removeAttribute("data-mg-attach");
    const binary = atob(job.data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const files = new DataTransfer();
    files.items.add(new File([bytes], String(job.name ?? "photo.jpg").slice(0, 80), { type: job.type }));
    input.files = files.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
})();
