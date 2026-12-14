/*
 * Reads a Facebook group post and its comments from the page the admin has open.
 * Only looks at the page and clicks what a person would click to see every comment; it sends nothing anywhere.
 * fb.js passes what this returns to the site.
 *
 * How Facebook builds a post (checked on the group in November 2026, Bulgarian and English interface):
 *   - an opened post sits in a [role="dialog"] over the group's feed (or in [role="main"] on some layouts)
 *   - every comment is a [role="article"] labelled "Коментар от <име> …" ("Comment by …"); replies say "Отговор от"
 *   - its date is a link whose address carries comment_id (and reply_comment_id for a reply)
 *   - the comment's words are in div[dir="auto"]; the writer's name is the first link with text
 *   - a post's date is the text of its link to itself ("16 ч", "3 д"); the full date in that link's label is in
 *     another time zone, so only the short text is used
 *   - a menu button ("Най-уместните") switches to "Всички коментари", which lists them oldest first
 *   - a comment's replies sit next to it (not inside it), folded behind a "Вижте 1 отговор" button
 *   - "Отговор" under a comment opens a [role="textbox"] in a form next to it, already holding the person's name;
 *     the form's send button is labelled "Публикуване на коментара"
 *   - the writer's name links to their page inside the group, /groups/<group>/user/<number of the profile>/; that page
 *     has a "Съобщение" button, which opens the chat with them in a small window at the bottom of the page
 *     (the address facebook.com/messages/t/<number> does not: for some people it shows no field to write in)
 *   - the chat's field is a [role="textbox"] labelled "Пишете на <име>"; a paste event puts text with its lines in it
 *     (typed text loses them), and then a button labelled "Натиснете Enter, за да изпратите" appears
 *   - the group's page has a "Напишете нещо..." button; it opens a [role="dialog"] "Създаване на публикация" with a
 *     [role="textbox"] (Lexical, labelled "Създаване на публична публикация..."), an <input type="file" multiple>
 *     for photos, and a "Публикуване" button (aria-disabled until there is something to post). A paste keeps the
 *     lines; a File set on the input (DataTransfer + "change") shows up as an <img src="blob:…"> in the box.
 *     Closing the box keeps what was in it until the page reloads (checked 2026-12-01, nothing was published)
 *   - while the page is hidden (another tab in front, the window covered or minimised) scrolling loads nothing more:
 *     the group's feed stopped growing the moment its tab went to the background
 *   - the group's feed ([role="feed"]) starts with a sort button ("сортиране на канала с групи по" + the current
 *     order); its menu holds [role="menuitemradio"] "Най-уместните", "Скорошна дейност", "Нови публикации" with
 *     aria-checked. The default is "Скорошна дейност": posts with the newest comments first, so a post nobody wrote
 *     under lately sinks far down. ?sorting_setting=CHRONOLOGICAL opens the group with "Нови публикации" (checked
 *     2026-12-02): every post in the order it was published, newest first
 *   - the feed fills in only the posts near the screen (about a screen above and two below); the others stay as
 *     empty boxes of the same height, so the feed is read a little at a time while scrolling
 *   - under every post in the feed a button is labelled "Коментирайте публикацията на <име>, 41 коментара" (no number:
 *     none yet; on some posts "Коментар за публикацията на <име>, 1 коментар"); a post the admin closed has no such
 *     button but the line "Администратор изключи коментирането за тази публикация."
 */
(() => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const text = (el) => (el?.innerText ?? "").replace(/\u00a0/g, " ").trim();

  const POST_URL = /\/groups\/([^/?#]+)\/(?:posts|permalink)\/(\d+)/;
  const COMMENT = /^(коментар от|comment by)\s+/i;
  const REPLY = /^(отговор от|reply by)\s+/i;
  const SORT = /^(най-уместните|най-подходящите|най-подходящи|топ коментари|най-новите|всички коментари|most relevant|top comments|newest|all comments)$/i;
  const SORT_ALL = /^(всички коментари|all comments)/i;
  // "Преглед на още коментари", "Вижте още 12 коментара", "Преглед на предишни коментари", "View more comments"
  const MORE = /(още|предишни|повече|more|previous).{0,25}(коментар|comment)/i;
  const SEE_MORE = /^(вижте повече|виж повече|see more)$/i;
  // Under a comment: "Отговор" opens the box for a reply; "Вижте 1 отговор" / "Вижте всички 3 отговора" means it has some.
  const REPLY_BUTTON = /^(отговор|reply)$/i;
  const HAS_REPLIES = /^(вижте|виж|показване на|view|see)\s.{0,24}(отговор|repl)/i;
  // The send button of the reply box: "Публикуване на коментара" ("Comment" / "Post comment").
  const SEND = /(публикуване|^comment$|post)/i;
  // A person's page inside the group has a "Съобщение" button; the chat it opens has a field labelled
  // "Пишете на <име>", a send button "Натиснете Enter, за да изпратите" and "Затваряне на чата".
  const MESSAGE_BUTTON = /^(съобщение|изпращане на съобщение|изпрати съобщение|message|send message)$/i;
  const SEND_MESSAGE = /(enter.{0,12}изпрат|press enter to send)/i;
  // On top of the chat window: "<име>, настройки на чата". Somebody who takes messages only from friends gets no field
  // there, only "You can't message this account. It may help to add them as a friend" (seen in December 2026).
  const CHAT_SETTINGS = /(настройки на чата|chat settings)$/i;
  const CANNOT_MESSAGE = /(can.?t (send )?messages? (to )?this|не може(те|ш) да (пиш|изпра|отгов))/i;
  // Buttons that every person's page has: with them there, the page has loaded.
  const PERSON_PAGE = /^(преглед на профила|добавяне на приятел|приятели|view (main )?profile|add friend|friends)/i;
  const CLOSE_CHAT = /^(затваряне на чата|close chat)$/i;
  // A date as Facebook writes it next to a post: "Току-що", "16 ч", "3 д", "Вчера в 10:30", "14 ноември", "November 14".
  const STAMP = /^(току-що|сега|just now|вчера|yesterday|\d{1,3}\s*[a-zа-я]{1,5}\.?$|\d{1,2}\.? [a-zа-я]{3,}|[a-zа-я]{3,}\.? \d{1,2})/i;
  const COMMENT_ARTICLE = '[aria-label^="Коментар"], [aria-label^="Отговор"], [aria-label^="Comment"], [aria-label^="Reply"]';
  const COMMENT_FIELD = /^(коментир|отговор|напишете|comment|reply|write)/i;
  const MESSAGE = '[data-ad-rendering-role="story_message"], [data-ad-preview="message"], [data-ad-comet-preview="message"]';
  // The group's box for a new post: "Напишете нещо..." opens it; its send button is labelled "Публикуване".
  const COMPOSER_OPEN = /^(напишете нещо|write something)/i;
  const POST_BUTTON = /^(публикуване|post)$/i;

  /**
   * Facebook loads no more posts or comments into a page that is not on the screen, so before every step that
   * needs them fb.js gets the chance to wait until it is (mgScrape.gate).
   */
  const gate = () => globalThis.mgScrape.gate?.();

  async function waitFor(fn, ms, step = 300) {
    const until = Date.now() + ms;
    for (;;) {
      const value = fn();
      if (value) return value;
      if (Date.now() > until) return null;
      await sleep(step);
    }
  }

  /** The number of the post the address bar points to, with its group. */
  function postInAddress() {
    const m = location.pathname.match(POST_URL);
    if (m) return { group: m[1], fbId: m[2] };
    const multi = new URLSearchParams(location.search).get("multi_permalinks");
    const group = location.pathname.match(/\/groups\/([^/?#]+)/);
    return multi && /^\d+$/.test(multi) && group ? { group: group[1], fbId: multi } : null;
  }

  const isComment = (article) => {
    const label = article.getAttribute("aria-label") ?? "";
    return COMMENT.test(label) || REPLY.test(label);
  };

  /**
   * The opened post: the innermost dialog that holds one. On a layout without the dialog, the post on the page
   * whose links carry the number in the address bar (the page also lists other posts of the group).
   */
  function postRoot() {
    const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter((d) => d.querySelector('[role="article"]'));
    if (dialogs.length > 0) return dialogs[dialogs.length - 1];
    const here = postInAddress();
    const main = here && document.querySelector('[role="main"]');
    if (!main) return null;
    return [...main.querySelectorAll('[role="article"]')].find((a) => !isComment(a) && !a.parentElement.closest('[role="article"]') && a.querySelector(`a[href*="/${here.fbId}"]`)) ?? null;
  }

  const commentArticles = (root) => [...root.querySelectorAll('[role="article"][aria-label]')].filter(isComment);

  const buttons = (root) => [...root.querySelectorAll('[role="button"]')];

  /** Switches the comments to "Всички коментари": nothing filtered out, oldest first. */
  async function showAll(root) {
    const menu = buttons(root).find((b) => b.getAttribute("aria-haspopup") === "menu" && SORT.test(text(b)));
    if (!menu) return false;
    if (SORT_ALL.test(text(menu))) return true;
    menu.click();
    const item = await waitFor(() => [...document.querySelectorAll('[role="menuitem"], [role="menuitemradio"]')].find((m) => SORT_ALL.test(text(m))), 3000);
    if (!item) {
      // The menu did not open the way we know it: close it and read the comments as they are.
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true }));
      return false;
    }
    item.click();
    await waitFor(() => {
      const again = buttons(root).find((b) => b.getAttribute("aria-haspopup") === "menu" && SORT.test(text(b)));
      return again && SORT_ALL.test(text(again));
    }, 5000);
    await sleep(1500);
    return true;
  }

  /** Presses "още коментари" and scrolls to the end until no new comment shows up. Replies are left folded. */
  async function loadAll(root, onProgress) {
    const scrollers = [...root.querySelectorAll("div")].filter((d) => d.scrollHeight > d.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(d).overflowY));
    let quiet = 0;
    for (let round = 0; round < 150 && quiet < 2; round++) {
      await gate();
      const before = commentArticles(root).length;
      let clicked = 0;
      for (const b of buttons(root)) {
        const label = text(b);
        if (label.length < 60 && MORE.test(label) && b.getAttribute("aria-haspopup") !== "menu") {
          b.click();
          clicked++;
        }
      }
      for (const s of scrollers) s.scrollTop = s.scrollHeight;
      if (scrollers.length === 0) window.scrollTo(0, document.documentElement.scrollHeight);
      await sleep(1500);
      const after = commentArticles(root).length;
      onProgress?.({ count: after });
      quiet = after === before && clicked === 0 ? quiet + 1 : 0;
    }
  }

  /** The address a link in a post really leads to (Facebook wraps outside links in l.php?u=…). */
  function unwrap(href) {
    try {
      const url = new URL(href, location.href);
      const target = /(^|\.)facebook\.com$/.test(url.hostname) && url.pathname === "/l.php" ? url.searchParams.get("u") : null;
      const out = new URL(target ?? url.href);
      out.searchParams.delete("fbclid");
      return out.href;
    } catch {
      return null;
    }
  }

  /** Parts of an element that belong to this comment and not to a comment nested in it. */
  const own = (article, selector) => [...article.querySelectorAll(selector)].filter((el) => el.closest('[role="article"]') === article);

  /** The part of the page that belongs to one comment: the comment, its replies and the box for a new reply. */
  function blockOf(article, root) {
    const topLevel = (el) => [...el.querySelectorAll('[role="article"][aria-label]')].filter((a) => COMMENT.test(a.getAttribute("aria-label") ?? "")).length;
    let block = article;
    while (block.parentElement && block.parentElement !== root && topLevel(block.parentElement) === 1) block = block.parentElement;
    return block;
  }

  /** True when somebody already replied under the comment (shown, or folded behind "Вижте 1 отговор"). */
  const hasReplies = (block) => [...block.querySelectorAll('[role="article"][aria-label]')].some((a) => REPLY.test(a.getAttribute("aria-label") ?? "")) || buttons(block).some((b) => HAS_REPLIES.test(text(b)));

  function readComment(article, root) {
    const label = article.getAttribute("aria-label") ?? "";
    const stamp = own(article, 'a[href*="comment_id="]')[0];
    let id = null;
    let postId = null;
    let reply = REPLY.test(label);
    if (stamp) {
      const url = new URL(stamp.href, location.href);
      const params = url.searchParams;
      postId = url.pathname.match(POST_URL)?.[2] ?? null;
      id = params.get("reply_comment_id") ?? params.get("comment_id");
      if (params.get("reply_comment_id")) reply = true;
    }
    const words = own(article, 'div[dir="auto"]').filter((d) => !d.closest("a") && !d.parentElement.closest('div[dir="auto"]'));
    const body = words.map(text).filter(Boolean).join(" ");
    const writer = own(article, "a").find((a) => a !== stamp && text(a) && !/comment_id=/.test(a.href) && !words.some((w) => w.contains(a)));
    const name = (writer ? text(writer).split("\n")[0] : label.replace(COMMENT, "").replace(REPLY, "").replace(/\s+(преди|на коментара|to\s).*$/i, "")).trim();
    // The writer's link is their page inside the group: /groups/<group>/user/<number of the profile>/
    const userId = writer ? (new URL(writer.href, location.href).pathname.match(/\/user\/(\d+)/)?.[1] ?? null) : null;
    return { id: id && /^\d+$/.test(id) ? id : null, postId, name, userId, text: body, reply, time: stamp ? text(stamp).slice(0, 40) : "", answered: !reply && hasReplies(blockOf(article, root)) };
  }

  async function readPost(root) {
    const articles = commentArticles(root);
    const read = articles.map((a) => readComment(a, root)).filter((c) => c.name && c.text);

    // Which post this is: the address bar says it, or the comments' own links do.
    let post = postInAddress();
    if (!post) {
      for (const a of articles) {
        const link = own(a, 'a[href*="comment_id="]')[0];
        const m = link && new URL(link.href, location.href).pathname.match(POST_URL);
        if (m) {
          post = { group: m[1], fbId: m[2] };
          break;
        }
      }
    }
    if (!post) return null;
    // Only this post's comments. When the post did not open (deleted, or Facebook showed the group instead),
    // the page still holds comments of other posts; their links name the post they belong to.
    const inDialog = root.getAttribute("role") === "dialog";
    const comments = read.filter((c) => (c.postId ? c.postId === post.fbId : inDialog)).map((c) => ({ id: c.id, name: c.name, userId: c.userId, text: c.text, reply: c.reply, time: c.time, answered: c.answered }));

    const message = [...root.querySelectorAll(MESSAGE)].find((m) => !m.closest('[role="article"][aria-label]')) ?? null;
    if (message) {
      const more = buttons(message).find((b) => SEE_MORE.test(text(b)));
      if (more) {
        more.click();
        await sleep(500);
      }
    }
    const links = message ? [...new Set([...message.querySelectorAll("a[href]")].map((a) => unwrap(a.href)).filter((href) => href && !/(^|\.)facebook\.com$/.test(new URL(href).hostname)))] : [];

    // The writer of the post: the first named person link that is not inside a comment.
    const first = [...root.querySelectorAll('a[href*="/user/"]')].find((a) => text(a) && !commentArticles(root).some((c) => c.contains(a)));
    const heading = text(root).split("\n")[0].match(/^Публикацията на (.+)$|^(.+?)['’]s post$/i);
    const author = first ? text(first).split("\n")[0] : (heading?.[1] ?? heading?.[2] ?? "");

    // The date the post shows: its link to itself, outside the comments.
    const dated = [...root.querySelectorAll(`a[href*="/${post.fbId}"]`)].find((a) => !/comment_id=/.test(a.href) && !commentArticles(root).some((c) => c.contains(a)) && STAMP.test(text(a)));

    return {
      fbId: post.fbId,
      stamp: dated ? text(dated).slice(0, 80) : "",
      url: `https://www.facebook.com/groups/${post.group}/posts/${post.fbId}/`,
      text: text(message).replace(/\s*(Вижте по-малко|See less)\s*$/i, "").slice(0, 5000),
      author: author.slice(0, 120),
      links: links.slice(0, 30),
      comments: comments.slice(0, 3000),
    };
  }

  /**
   * Reads the post that is open on the page. Throws "no-post" when there is none.
   * onProgress gets { count } while the comments load.
   */
  async function collect(onProgress) {
    await gate();
    const root = await waitFor(postRoot, 15000);
    if (!root) throw new Error("no-post");
    // The post's own text (or its first comment) shows that it finished loading.
    await waitFor(() => root.querySelector(MESSAGE) || commentArticles(root).length > 0, 10000);
    await showAll(root);
    await loadAll(root, onProgress);
    const post = await readPost(root);
    // Neither the post's own text nor a comment of its own: the post did not open.
    if (!post || (!post.text && post.comments.length === 0)) throw new Error("no-post");
    return post;
  }

  /**
   * Puts text into one of Facebook's writing fields (a reply under a comment, a chat) and tells whether it is
   * there. `find` gives the field as it is at that moment, because Facebook may replace it while it loads;
   * `there` says whether a field holds what it should. Several ways are tried, each only while the text is not
   * in yet, so nothing is ever written twice:
   *   1. a paste made by page.js in the page's own world, which is how a person's paste arrives (keeps the lines);
   *   2. the same paste made from here;
   *   3. the text handed over as a drop (keeps the lines too);
   *   4. typed on one line.
   * If none works the window may be behind another one: fb.js is asked to bring it forward, and it is tried again.
   */
  async function typeInto(find, words, there) {
    const caret = (box) => {
      box.focus();
      const selection = getSelection();
      selection.selectAllChildren(box);
      selection.collapseToEnd();
    };
    const data = () => {
      const d = new DataTransfer();
      d.setData("text/plain", words);
      return d;
    };
    const ways = [
      (box) => {
        const token = Math.random().toString(36).slice(2);
        box.setAttribute("data-mg-type", token);
        window.dispatchEvent(new CustomEvent("mg-fb-type", { detail: JSON.stringify({ token, words }) }));
      },
      (box) => box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data(), bubbles: true, cancelable: true })),
      (box) => box.dispatchEvent(new InputEvent("beforeinput", { inputType: "insertFromDrop", dataTransfer: data(), bubbles: true, cancelable: true })),
      () => document.execCommand("insertText", false, words.replace(/\s*\n\s*/g, " ")),
    ];
    for (let round = 0; round < 3; round++) {
      for (const way of ways) {
        const box = find();
        if (!box) break;
        if (there(box)) return true;
        const had = text(box);
        caret(box);
        await sleep(250);
        try {
          way(box);
        } catch {
          // This way is not available here: the next one is tried.
        }
        if (await waitFor(() => { const now = find(); return now && there(now); }, 1500, 150)) return true;
        // Something went in but not what should be there (half of it, or twice): give it a moment, then stop rather than send it.
        const now = find();
        if (now && text(now) !== had) return Boolean(await waitFor(() => { const later = find(); return later && there(later); }, 2000, 200));
      }
      if (!document.hasFocus()) await globalThis.mgScrape.needFocus?.();
      await sleep(2000);
    }
    const last = find();
    return Boolean(last && there(last));
  }

  /**
   * Writes a reply under one comment of the open post, the way a person does: "Отговор", the text, send.
   * Returns "sent"; "answered" when the comment already has a reply (nothing is written); "missing" when the comment
   * is no longer on the page; or what went wrong: "no-button" (this profile cannot reply here), "no-box", "no-type",
   * "no-send", "not-sent".
   */
  async function reply(commentId, replyText) {
    const root = postRoot();
    if (!root) return "missing";
    const article = commentArticles(root).find((a) => {
      const c = readComment(a, root);
      return c.id === commentId && !c.reply;
    });
    if (!article) return "missing";
    const block = blockOf(article, root);
    if (hasReplies(block)) return "answered";
    const open = own(article, '[role="button"]').find((b) => REPLY_BUTTON.test(text(b)));
    if (!open) return "no-button";

    article.scrollIntoView({ block: "center" });
    const boxes = () => [...block.querySelectorAll('[role="textbox"][contenteditable="true"]')];
    const before = new Set(boxes());
    open.click();
    const box = await waitFor(() => boxes().find((b) => !before.has(b)), 5000);
    if (!box) return "no-box";

    // Facebook starts the reply with the person's name; the text goes after it, once.
    const times = (b) => text(b).split(replyText).length - 1;
    const typed = await typeInto(() => (box.isConnected ? box : boxes().find((b) => !before.has(b))), replyText, (b) => times(b) === 1);
    if (!typed) return "no-type";

    const send = buttons(box.closest("form") ?? block).find((b) => SEND.test(b.getAttribute("aria-label") ?? ""));
    if (!send) return "no-send";
    send.click();
    // Sent when the reply shows up under the comment, or the box is gone or empty again.
    const sent = await waitFor(() => hasReplies(block) || !box.isConnected || !text(box).includes(replyText), 12000);
    return sent ? "sent" : "not-sent";
  }

  /**
   * Writes a private message to the person whose page inside the group is open (/groups/<group>/user/<number>/),
   * the way a person does: "Съобщение", the text in the chat that opens, send.
   * Returns "sent", or what stopped it: "no-profile" (this is not that person's page), "not-loaded" (the page stayed
   * empty), "no-button" (no "Съобщение" button: the person takes no messages from this profile), "not-allowed"
   * (the chat opens without a field: the person takes messages only from friends), "no-box" (no chat opened),
   * "wrong-person" (the chat that opened is another person's: nothing is written), "draft" (somebody already started a
   * message there), "no-type" (the text would not go into the field), "no-focus" (the same, with the window behind
   * another one), "no-send", "not-sent". `mgScrape.step` is told each step, `mgScrape.note` holds what was seen on a failure.
   */
  async function message(userId, name, words) {
    const step = (code, detail) => globalThis.mgScrape.step?.(code, detail);
    globalThis.mgScrape.note = "";
    await gate();
    if (!new RegExp(`/user/${userId}(/|$)`).test(location.pathname)) return "no-profile";
    step("msg-button");
    const messageButton = () => buttons(document).find((b) => MESSAGE_BUTTON.test((b.getAttribute("aria-label") || text(b)).trim()));
    // Only the time the page is on the screen counts: behind another window Facebook does not finish loading it.
    // Once the page's other buttons are there, the missing one is not coming: half the wait is enough.
    const named = (b) => (b.getAttribute("aria-label") || text(b)).replace(/\s+/g, " ").trim();
    // (A person's page has no [role="main"].)
    const loaded = () => buttons(document).some((b) => PERSON_PAGE.test(named(b)));
    let open = null;
    for (let left = 20000; (left > 10000 || (left > 0 && !loaded())) && !(open = messageButton()); left -= 250) {
      await gate();
      await sleep(250);
    }
    // The name on top of the person's page: "(3) Име Фамилия | Facebook".
    const title = document.title.replace(/^\(\d+\+?\)\s*/, "").replace(/\s*\|\s*Facebook\s*$/i, "").trim();
    if (!open) {
      const labels = buttons(document).map(named).filter((l) => PERSON_PAGE.test(l) || /съобщ|messag/i.test(l));
      globalThis.mgScrape.note = `page ${title.slice(0, 40) || "без име"}, buttons ${labels.join(" / ").slice(0, 60) || "няма"}`;
      return loaded() ? "no-button" : "not-loaded";
    }

    // The chat's writing field is labelled "Пишете на <име>". Fields for comments on the page are not it.
    const label = (box) => (box.getAttribute("aria-label") ?? "").trim().toLowerCase();
    const chatField = (box) => !COMMENT_FIELD.test(label(box));
    const wordsOf = (s) => s.toLowerCase().normalize("NFC").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const LABEL_WORDS = new Set(["пишете", "на", "до", "съобщение", "напишете", "message", "to", "write", "a", "aa"]);
    const people = [wordsOf(name), wordsOf(title)].filter((w) => w.length > 0);
    const holds = (all, some) => some.every((w) => all.includes(w));
    /** The chat window around a field: the nearest part of the page that also holds its close button. */
    const windowOf = (box) => {
      let el = box.parentElement;
      while (el && el !== document.body && !buttons(el).some((b) => CLOSE_CHAT.test(b.getAttribute("aria-label") ?? ""))) el = el.parentElement;
      return el && el !== document.body ? el : null;
    };
    /** Whether a field is this person's chat: their whole name is in its label or, when the label has no name or just the first one, on top of its window. */
    const same = (box) => {
      if (!chatField(box)) return false;
      const named = wordsOf(label(box)).filter((w) => !LABEL_WORDS.has(w));
      if (people.some((p) => holds(named, p) || (named.length > 1 && holds(p, named)))) return true;
      // Only part of the name is in the label (or none): the top of the chat decides. Another name is another person.
      if (!people.some((p) => holds(p, named))) return false;
      const chat = windowOf(box);
      const top = chat ? wordsOf([chat.getAttribute("aria-label") ?? "", ...[...chat.querySelectorAll("h1, h2, h3, h4, a[aria-label]"), ...[...chat.querySelectorAll("[aria-label]")].filter((e) => CHAT_SETTINGS.test(label(e)))].map((e) => `${e.getAttribute("aria-label") ?? ""} ${text(e)}`)].join(" ")) : [];
      return people.some((p) => holds(top, p));
    };
    const boxes = () => [...document.querySelectorAll('[role="textbox"][contenteditable="true"]')];
    const before = new Set(boxes());
    step("msg-chat");
    // The chat opens as a small window at the bottom of the page; one left open from before is reused.
    const field = () => boxes().find(same);
    /** The whole of this person's chat window, with or without a field in it. */
    const chatWindow = () => {
      const top = [...document.querySelectorAll("[aria-label]")].find((e) => CHAT_SETTINGS.test(label(e)) && people.some((p) => holds(wordsOf(label(e)), p)));
      if (!top) return null;
      const closers = (el) => buttons(el).filter((b) => CLOSE_CHAT.test(b.getAttribute("aria-label") ?? "")).length;
      let el = top;
      while (el.parentElement && el.parentElement !== document.body && closers(el.parentElement) <= 1 && !el.parentElement.contains(messageButton() ?? open)) el = el.parentElement;
      return el;
    };
    // Pressed before Facebook is ready for it, the button does nothing: it is pressed again until a chat is there.
    let first = null;
    let pressed = 0;
    let openFor = 0;
    for (let left = 25000; left > 0 && !(first = field()); left -= 300) {
      await gate();
      const chat = chatWindow();
      if (chat) {
        openFor += 300;
        if (openFor > 2500 && CANNOT_MESSAGE.test(text(chat))) {
          buttons(chat).find((b) => CLOSE_CHAT.test(b.getAttribute("aria-label") ?? ""))?.click();
          return "not-allowed";
        }
        if (openFor > 12000) break;
      } else if (Date.now() - pressed > 2500) {
        pressed = Date.now();
        (messageButton() ?? open).click();
      }
      await sleep(300);
    }
    if (!first && chatWindow()) {
      globalThis.mgScrape.note = `chat without a field: ${text(chatWindow()).replace(/\s+/g, " ").slice(-90)}`;
      return "no-box";
    }
    // A chat did open, but it is labelled with another name: nothing is written there.
    if (!first) {
      const other = boxes().find((b) => !before.has(b) && chatField(b));
      if (!other) return "no-box";
      globalThis.mgScrape.note = `chat ${label(other).slice(0, 60)}, page ${title.slice(0, 40)}`;
      return "wrong-person";
    }
    // While the chat loads Facebook may put a new field in place of the first one: wait until it stays the same.
    let box = first;
    let swaps = 0;
    for (let calm = 0, i = 0; calm < 3 && i < 20; i++) {
      await sleep(600);
      const now = field();
      if (now && now !== box) swaps++;
      calm = now && now === box ? calm + 1 : 0;
      if (now) box = now;
    }
    if (!field()) return "no-box";
    if (text(field())) return "draft";

    step("msg-type");
    // The text goes in whole and must be there exactly, lines apart or not, before anything is sent.
    const squash = (s) => s.replace(/\s+/g, " ").trim();
    const whole = (b) => squash(text(b)) === squash(words);
    if (!(await typeInto(field, words, whole))) {
      // What the page looked like, kept with the failure so the cause can be found afterwards.
      const now = field();
      globalThis.mgScrape.note = `focus ${Number(document.hasFocus())}, visible ${Number(document.visibilityState === "visible")}, swaps ${swaps}, field ${now ? (text(now) ? `holds ${text(now).length} of ${words.length}` : "empty") : "gone"}`;
      // What did go in is taken out again: the field was empty before, and a half-written text would stop the next try.
      if (now && text(now)) {
        now.focus();
        document.execCommand("selectAll");
        document.execCommand("delete");
      }
      return document.hasFocus() ? "no-type" : "no-focus";
    }
    box = field();

    const scope = windowOf(box) ?? document;
    const send = await waitFor(() => [...scope.querySelectorAll("[aria-label]")].find((b) => SEND_MESSAGE.test(b.getAttribute("aria-label") ?? "")), 5000);
    if (!send) return "no-send";
    // Nothing but the message may be in the field at the moment it goes.
    if (!field() || !whole(field())) return "no-type";
    step("msg-send");
    globalThis.mgScrape.beforeSend?.();
    send.click();
    // Sent when the field is empty again (or the chat closed itself).
    const sent = await waitFor(() => !field() || !text(field()), 15000);
    if (!sent) return "not-sent";
    await sleep(1500);
    if (scope !== document) buttons(scope).find((b) => CLOSE_CHAT.test(b.getAttribute("aria-label") ?? ""))?.click();
    return "sent";
  }

  /**
   * Puts up a new post in the group whose page is open, the way a person does: "Напишете нещо...", the text, the
   * photo, "Публикуване". `photo` is { name, type, data (base64) }. `beforePost` is asked right before the button is
   * pressed and must say yes (the site then knows the post is going up, so it never hands it out twice).
   * Returns { outcome: "posted", postUrl } (postUrl when the new post was found in the feed), or the reason it stopped:
   * "no-composer" (no box for a new post: not the group's page, or this profile cannot post there), "no-box",
   * "draft" (somebody already started a post there: left alone), "no-type", "no-focus", "no-photo",
   * "no-post-button", "offline" (the site could not be told), "not-posted".
   */
  async function publish(words, photo, beforePost) {
    await gate();
    if (!/^\/groups\//.test(location.pathname)) return { outcome: "no-composer" };
    const main = () => document.querySelector('[role="main"]') ?? document;
    const opener = await waitFor(() => buttons(main()).find((b) => COMPOSER_OPEN.test(text(b))), 20000);
    if (!opener) return { outcome: "no-composer" };

    const fieldIn = (d) => d.querySelector('[role="textbox"][contenteditable="true"]');
    const postButtonIn = (d) => buttons(d).find((b) => POST_BUTTON.test((b.getAttribute("aria-label") ?? "").trim()));
    const composer = () => [...document.querySelectorAll('[role="dialog"]')].find((d) => fieldIn(d) && postButtonIn(d)) ?? null;
    const field = () => {
      const d = composer();
      return d ? fieldIn(d) : null;
    };
    // The photos in the box are shown from blob: addresses (the writer's picture and the icons are not).
    const pictures = () => [...(composer()?.querySelectorAll('img[src^="blob:"]') ?? [])];

    opener.click();
    if (!(await waitFor(field, 15000))) return { outcome: "no-box" };
    await sleep(800);
    if (text(field()) || pictures().length > 0) return { outcome: "draft" };

    // Letters and digits only: Facebook may turn ":)" into a picture or a link into a link, the words stay the same.
    const bare = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
    const whole = (b) => bare(text(b)) === bare(words);
    if (!(await typeInto(field, words, whole))) {
      globalThis.mgScrape.note = `focus ${Number(document.hasFocus())}, visible ${Number(document.visibilityState === "visible")}, field ${field() ? (text(field()) ? `holds ${text(field()).length} of ${words.length}` : "empty") : "gone"}`;
      return { outcome: document.hasFocus() ? "no-type" : "no-focus" };
    }

    if (photo) {
      const before = pictures().length;
      const ways = [
        // From the page's own world (page.js), the way it was seen to work on the group.
        (input) => {
          const token = Math.random().toString(36).slice(2, 12);
          input.setAttribute("data-mg-attach", token);
          window.dispatchEvent(new CustomEvent("mg-fb-attach", { detail: JSON.stringify({ token, name: photo.name, type: photo.type, data: photo.data }) }));
        },
        // The same from here.
        (input) => {
          const binary = atob(photo.data);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
          const files = new DataTransfer();
          files.items.add(new File([bytes], photo.name, { type: photo.type }));
          input.files = files.files;
          input.dispatchEvent(new Event("change", { bubbles: true }));
        },
      ];
      let added = false;
      for (const way of ways) {
        const input = composer()?.querySelector('input[type="file"]');
        if (!input) break;
        way(input);
        if (await waitFor(() => pictures().length > before, 20000, 400)) {
          added = true;
          break;
        }
      }
      if (!added) return { outcome: "no-photo" };
      // The photo goes up while the box is open; the words must still be there, once.
      await sleep(1500);
      if (pictures().length !== before + 1) return { outcome: "no-photo" };
      if (!field() || !whole(field())) return { outcome: "no-type" };
    }

    // "Публикуване" turns on once the photo has gone up.
    const ready = await waitFor(() => {
      const d = composer();
      const b = d && postButtonIn(d);
      return b && b.getAttribute("aria-disabled") !== "true" ? b : null;
    }, 90000, 500);
    if (!ready) return { outcome: "no-post-button" };
    if (!(await beforePost())) return { outcome: "offline" };
    // Nothing but the post may be in the box at the moment it goes.
    if (!field() || !whole(field())) return { outcome: "no-type" };
    const box = composer();
    postButtonIn(box)?.click();

    // Up when the box closes. It may stay open a while as the post goes out.
    const closed = await waitFor(() => !box.isConnected || !composer(), 90000, 500);
    if (!closed) return { outcome: "not-posted" };
    return { outcome: "posted", postUrl: await findNewPost(words) };
  }

  /** The address of a post just put up: the one in the group's feed that starts with the same first line. */
  async function findNewPost(words) {
    const bare = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
    const head = bare(words.split("\n").find((l) => l.trim()) ?? "");
    if (head.length < 4) return null;
    const found = await waitFor(() => {
      const feed = document.querySelector('[role="feed"]');
      if (!feed) return null;
      for (const message of feed.querySelectorAll(MESSAGE)) {
        if (!bare(text(message)).startsWith(head)) continue;
        // The post around the words: the nearest part of the page that holds a link to a post of the group.
        for (let el = message.parentElement, i = 0; el && el !== feed && i < 30; el = el.parentElement, i++) {
          const link = [...el.querySelectorAll('a[href*="/posts/"], a[href*="/permalink/"]')].find((a) => !/comment_id=/.test(a.href));
          if (!link) continue;
          const m = new URL(link.href, location.href).pathname.match(POST_URL);
          if (m) return `https://www.facebook.com/groups/${m[1]}/posts/${m[2]}/`;
        }
      }
      return null;
    }, 20000, 1000);
    return found ?? null;
  }

  /* ---------- walking the group's feed ---------- */

  const HOUR = 3600000;
  const UNIT_HOURS = { с: 0, сек: 0, s: 0, м: 1 / 60, мин: 1 / 60, m: 1 / 60, ч: 1, h: 1, д: 24, d: 24, седм: 168, w: 168, г: 8760, y: 8760 };
  const MONTHS = {
    януари: 0, февруари: 1, март: 2, април: 3, май: 4, юни: 5, юли: 6, август: 7, септември: 8, октомври: 9, ноември: 10, декември: 11,
    яну: 0, фев: 1, мар: 2, апр: 3, авг: 7, сеп: 8, септ: 8, окт: 9, ное: 10, ноем: 10, дек: 11,
    january: 0, february: 1, march: 2, april: 3, may: 4, june: 5, july: 6, august: 7, september: 8, october: 9, november: 10, december: 11,
    jan: 0, feb: 1, mar: 2, apr: 3, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11,
  };

  /**
   * The latest moment a post can have been published, from the date Facebook shows next to it ("16 ч", "3 д",
   * "Вчера в 10:30", "14 ноември", "14 ноември 2025 г."); null when the text is not understood. The site reads the
   * same dates for itself (lib/fb-since.ts); here they only tell when the walk down the feed has gone far enough.
   */
  function stampLatest(stamp, now = Date.now()) {
    const s = (stamp ?? "").replace(/\s+/g, " ").trim().toLowerCase();
    if (!s) return null;
    if (/^(току-що|сега|just now|now)$/.test(s)) return now;
    const ago = s.match(/^(\d{1,3}) ?([a-zа-я]+)\.?$/);
    if (ago) return ago[2] in UNIT_HOURS ? now - Number(ago[1]) * UNIT_HOURS[ago[2]] * HOUR : null;
    if (/^(вчера|yesterday)/.test(s)) return now;
    const dayFirst = s.match(/^(\d{1,2})\.? ([a-zа-я]+)\.?,?(?: (\d{4}))?/);
    const monthFirst = s.match(/^([a-zа-я]+)\.? (\d{1,2})(?:,? (\d{4}))?/);
    const day = dayFirst ? Number(dayFirst[1]) : monthFirst ? Number(monthFirst[2]) : null;
    const month = MONTHS[dayFirst ? dayFirst[2] : monthFirst ? monthFirst[1] : ""];
    if (day == null || month == null || day < 1 || day > 31) return null;
    const typed = dayFirst?.[3] ?? monthFirst?.[3];
    let year = typed ? Number(typed) : new Date(now).getFullYear();
    // Without a year it is the latest such day that is not in the future.
    if (!typed && new Date(year, month, day).getTime() > now) year -= 1;
    // The last moment of that day on this computer (in Bulgaria, like the shop).
    return Math.min(new Date(year, month, day + 1).getTime() - 1, now);
  }

  // The button at the top of the feed says how it is sorted ("сортиране на канала с групи по" + "Нови публикации");
  // its menu offers "Най-уместните", "Скорошна дейност" and "Нови публикации" as [role="menuitemradio"].
  const NEWEST = /(нови публикации|new posts)/i;
  // Under every post in the feed: a button labelled "Коментирайте публикацията на <име>, 6 коментара", on some
  // posts "Коментар за публикацията на <име>, 1 коментар" (a comment itself is "Коментар от <име>").
  const COMMENT_ON = /^(коментирайте публикацията|коментар за публикацията|comment on|leave a comment)/i;

  // Not any menu button in the feed: every post has one too ("Действия за тази публикация").
  const sortButton = (feed) => [...feed.querySelectorAll('[role="button"][aria-haspopup]')].find((b) => /(сортиране|sort)/i.test(text(b)));
  const sortedNewest = (feed) => NEWEST.test(text(sortButton(feed)));

  /**
   * Makes the feed list the newest posts first. The address the extension opens asks for it
   * (?sorting_setting=CHRONOLOGICAL); when Facebook ignored that, the sort button's menu is used. False when neither
   * worked: then the posts come in the order of their last comment, and an older post may never be reached.
   */
  async function newestFirst() {
    const feed = () => document.querySelector('[role="feed"]');
    if (feed() && sortedNewest(feed())) return true;
    const button = feed() && sortButton(feed());
    if (!button) return false;
    button.click();
    const item = await waitFor(() => [...document.querySelectorAll('[role="menuitemradio"]')].find((i) => NEWEST.test(text(i))), 5000);
    if (!item) {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      return false;
    }
    if (item.getAttribute("aria-checked") !== "true") item.click();
    else document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    // The feed is built again in the new order.
    return Boolean(await waitFor(() => feed() && sortedNewest(feed()) && feed().querySelector('a[href*="/posts/"], a[href*="/permalink/"]'), 15000, 500));
  }

  // A post the admin closed has no comment button but a line "Администратор изключи коментирането за тази публикация."
  const COMMENTS_OFF = /(изключи(ха)? коментирането|коментирането е изключено|turned off commenting)/i;

  /**
   * How many comments the post in this box of the feed has, as its comment button says ("…, 6 коментара"; no number
   * is none); -1 when the admin turned commenting off (nothing new can come under it); null when it does not say exactly.
   */
  function commentCount(box) {
    for (const el of box.querySelectorAll("[aria-label]")) {
      const label = el.getAttribute("aria-label") ?? "";
      if (!COMMENT_ON.test(label)) continue;
      // "1,2 хил. коментара" is not an exact number.
      if (/\d[.,]\d|хил|\bk\b/i.test(label)) return null;
      const m = label.match(/(\d+)\s*(коментар|comment)/i);
      return m ? Number(m[1]) : 0;
    }
    return COMMENTS_OFF.test(text(box)) ? -1 : null;
  }

  /** The post in one box of the feed while it is filled in: its number, its address, its date and its comments. */
  function feedPost(box) {
    let post = null;
    for (const a of box.querySelectorAll('a[href*="/posts/"], a[href*="/permalink/"]')) {
      const url = new URL(a.href, location.href);
      const m = url.pathname.match(POST_URL);
      if (!m || url.searchParams.has("comment_id") || a.closest('[role="article"][aria-label]')?.matches(COMMENT_ARTICLE)) continue;
      // The post's own date is the first link to it ("16 ч", "3 д", "14 ноември"); a shared post's links come later.
      const stamp = STAMP.test(text(a)) ? text(a).slice(0, 80) : "";
      if (!post) post = { fbId: m[2], url: `https://www.facebook.com/groups/${m[1]}/posts/${m[2]}/`, stamp };
      else if (!post.stamp && stamp && m[2] === post.fbId) post.stamp = stamp;
      if (post.stamp) break;
    }
    if (post) post.comments = commentCount(box);
    return post;
  }

  /** How far one walk down the feed may go at most: a run that hits it says the walk is not complete. */
  const SCAN_MAX_MS = 40 * 60000;
  const SCAN_MAX_POSTS = 3000;
  /** Posts in a row published before the day the walk must reach: then it has gone far enough. */
  const SCAN_OLDER_IN_A_ROW = 4;
  /** Steps in a row in which nothing more loaded at the bottom of the feed: the group ends there, or Facebook stopped. */
  const SCAN_STALL_STEPS = 40;

  /**
   * Walks down the group's feed, newest posts first, until it meets posts published before `until` (milliseconds;
   * a day earlier, for safety) and returns every post it met: its number, address, date and comments.
   * Facebook fills in only the posts near the screen (the rest stay empty boxes), so the feed is read a little less
   * than a screen at a time. `complete` is false when the walk stopped before it got that far (the feed would not
   * sort, Facebook stopped loading, or the limits above): then posts further down may be missing.
   */
  async function scanFeed(onProgress, until = null) {
    await gate();
    if (!(await waitFor(() => document.querySelector('[role="feed"]'), 20000))) return { posts: [], complete: false, problem: "no-feed" };
    const sorted = await newestFirst();
    const reach = until == null ? null : until - 24 * HOUR;
    const found = new Map();
    const started = Date.now();
    let older = 0;
    let still = 0;
    let lastStamp = "";
    let end = null;
    while (!end) {
      await gate();
      const feed = document.querySelector('[role="feed"]');
      if (!feed) {
        end = "no-feed";
        break;
      }
      // Boxes in the order of the feed: newest first.
      for (const box of feed.children) {
        const post = feedPost(box);
        if (!post) continue;
        const had = found.get(post.fbId);
        if (had) {
          // Met first while it was still filling in: what it shows now.
          if (had.comments == null) had.comments = post.comments;
          continue;
        }
        found.set(post.fbId, post);
        if (post.stamp) lastStamp = post.stamp;
        const latest = stampLatest(post.stamp);
        if (latest == null) continue;
        older = reach != null && latest < reach ? older + 1 : 0;
      }
      // The page may call the walk off ("Спри") by answering false.
      if (onProgress?.({ count: found.size, stamp: lastStamp }) === false) end = "stopped";
      else if (reach != null && older >= SCAN_OLDER_IN_A_ROW) end = "reached";
      else if (found.size >= SCAN_MAX_POSTS || Date.now() - started > SCAN_MAX_MS) end = "limit";
      if (end) break;

      const before = document.documentElement.scrollHeight;
      const atBottom = window.scrollY + window.innerHeight >= before - 50;
      window.scrollBy(0, Math.round(window.innerHeight * 0.8));
      await sleep(900);
      if (atBottom && document.documentElement.scrollHeight <= before) {
        still += 1;
        // Facebook loads more when the end of the feed comes into view: back up a little and come down again.
        if (still % 5 === 0) {
          window.scrollBy(0, -window.innerHeight);
          await sleep(600);
          window.scrollTo(0, document.documentElement.scrollHeight);
        }
        if (still >= SCAN_STALL_STEPS) end = "stalled";
      } else {
        still = 0;
      }
    }
    window.scrollTo(0, 0);
    const complete = sorted && end === "reached";
    return { posts: [...found.values()], complete, problem: complete ? null : !sorted ? "no-sort" : end === "limit" || end === "stalled" ? "scan-short" : end };
  }

  globalThis.mgScrape = { collect, reply, message, publish, scanFeed, postRoot, postInAddress };
})();
