/*
 * The part of the extension that talks to the site, remembers how far "collect from all posts" got,
 * and starts that run by itself when the admin switched automatic collecting on.
 * Nothing here reads Facebook: the pages do that themselves (scrape.js) and hand over what they read.
 *
 * Kept in chrome.storage.local:
 *   conn   { api, token }   the site and the key it gave us (site.js, from Админ → От Facebook)
 *   crawl  { tabId, windowId, auto, stage: "scan" | "posts" | "done", group, scanTo, queue, skippedOld, seen,
 *            unchanged, scanProblem, index, results, stopped, replied, replyProblem }   replied / replyProblem:
 *            automatic answers left in this run, and why they stopped; auto / windowId: the run started by itself,
 *            in a window of its own; scanTo: how far back the walk down the group must go; seen / unchanged: posts
 *            it met, and the ones without new comments (not opened); queue items carry the comments the feed showed
 *   auto   { enabled, min, max, from, to, awake }   automatic collecting: every min–max minutes (a different number
 *            each time), between these hours of the day, keeping the screen on meanwhile
 *   autoError { at, error }   why the last automatic run could not start
 *   unseen  new claims since the popup was last opened (the number on the icon)
 *   outbox { tabId, windowId, list, index, sent, failed, done }   a round of messages to customers ("Готова за
 *            взимане" in the site's admin): list holds { id, userId, name, text, profileUrl } from the site
 *   outboxHold { until, why }   nothing is written to customers before this moment, and why (Facebook refused a
 *            message, "Спри", the window was closed, Facebook is open as a Page)
 *   goSeen   the site's stamp of the last "write now" of an admin: a new one ends the hold
 *   asPage { account, message }   the account of a Page that has no "Съобщение" button, and the message it was met on
 *   wroteAs [account]   accounts other than the person's own profile that did write to somebody
 *   unreported [{ id, outcome }]   messages whose outcome the site has not been told yet (it was unreachable)
 *   share  { tabId, windowId, job, startedAt, done }   a product being put up as a post in the group: job holds
 *            { id, name, text, photo, fileName } from the site
 *   shareUnreported [{ id, outcome, postUrl, detail }]   how posts ended, not told to the site yet
 */

/**
 * At most this many posts are opened in one run. Only posts with new comments are opened (the site leaves out the
 * rest), so it is reached only by the first run over a long period; the posts left over are opened by the next run.
 */
const MAX_POSTS = 400;

const AUTO_ALARM = "auto-collect";
const AUTO_WATCHDOG = "auto-watchdog";
const AUTO_DEFAULT = { enabled: false, min: 20, max: 40, from: 8, to: 23, awake: true };
/**
 * An automatic run that moves on no further for this long is stuck (its window is covered, Facebook hangs): it is
 * closed. Every post read and every minute of walking down the group moves the limit on, up to AUTO_MAX_RUN_MS.
 */
const AUTO_STUCK_MS = 15 * 60000;
const AUTO_MAX_RUN_MS = 3 * 60 * 60000;

/** The group's page with the newest posts first ("Нови публикации"), so a walk down it meets the posts in date order. */
function groupNewestFirst(group) {
  const url = new URL(group);
  url.searchParams.set("sorting_setting", "CHRONOLOGICAL");
  return url.href;
}

/** An automatic run made progress: it counts as stuck only if nothing more happens for AUTO_STUCK_MS. */
async function armWatchdog(crawl) {
  if (!crawl?.auto || crawl.stage === "done") return;
  await chrome.alarms.create(AUTO_WATCHDOG, { when: Math.min(crawl.startedAt + AUTO_MAX_RUN_MS, Date.now() + AUTO_STUCK_MS) });
}
/** The window an automatic run works in. Wide enough for Facebook to lay the group out the way scrape.js knows it. */
const AUTO_WINDOW = { width: 1040, height: 780 };

const SHARE_WATCHDOG = "share-watchdog";
/** A post that is still not up after this long is given up (its window is closed). */
const SHARE_MAX_RUN_MS = 12 * 60000;

const OUTBOX_ALARM = "outbox-check";
const OUTBOX_WATCHDOG = "outbox-watchdog";
/** The clock rings every half a minute (Chrome allows no less) and the site is asked twice each time. */
const OUTBOX_EVERY_MINUTES = 0.5;
const OUTBOX_SECOND_LOOK_MS = 15000;
/** A round in which nothing moves for this long is stuck; every message moves the limit on. */
const OUTBOX_MAX_RUN_MS = 5 * 60000;
/** Between two messages, so a long list does not go out in one burst: 3 to 6 seconds. */
const outboxPause = () => 3000 + Math.round(Math.random() * 3000);
/** After Facebook refuses a message, or a person stops the writing, nothing more is written for this long. */
const OUTBOX_HOLD_MS = 15 * 60000;

const store = {
  get: async (key) => (await chrome.storage.local.get(key))[key] ?? null,
  set: (key, value) => chrome.storage.local.set({ [key]: value }),
};

async function api(path, init = {}) {
  const conn = await store.get("conn");
  if (!conn) throw new Error("not-connected");
  let response;
  try {
    response = await fetch(conn.api + path, { ...init, headers: { Authorization: `Bearer ${conn.token}`, "Content-Type": "application/json" } });
  } catch {
    throw new Error("offline");
  }
  if (response.status === 401) throw new Error("unauthorized");
  const data = await response.json().catch(() => null);
  if (!data?.ok) throw new Error(data?.error ?? `http-${response.status}`);
  return data;
}

/**
 * Tells the site what is being done at this moment (Админ → От Facebook, „Какво прави ботът сега“; the words for the
 * codes are in the site, lib/fb-live-text.ts). Sent in order and never waited for: work does not stop for it.
 */
let liveQueue = [];
let liveSending = null;
let liveLast = "";
function live(code, data = {}) {
  const event = { code };
  if (data.name) event.name = String(data.name).slice(0, 120);
  if (data.detail) event.detail = String(data.detail).slice(0, 200);
  for (const key of ["n", "of"]) if (Number.isInteger(data[key]) && data[key] >= 0) event[key] = data[key];
  liveLast = code === "blocked" ? `${code} ${event.detail}` : code;
  liveQueue.push(event);
  liveSending ??= (async () => {
    while (liveQueue.length) {
      const events = liveQueue.splice(0, 30);
      await api("/api/fb/live", { method: "POST", body: JSON.stringify({ events }) }).catch(() => {});
    }
    liveSending = null;
  })();
}
/** Why messages wait: said once, not at every look. */
async function liveBlocked(why) {
  if (liveLast === `blocked ${why}` || (await store.get("saidBlocked")) === why) return;
  await store.set("saidBlocked", why);
  live("blocked", { detail: why });
}

const ingest = (post) => api("/api/fb/ingest", { method: "POST", body: JSON.stringify(post) });

/**
 * Tells the site how this extension is doing (its version, automatic collecting and when it starts next) and,
 * with `run`, what a finished run did. Админ → От Facebook shows it; when the site cannot be reached it is simply not told.
 */
async function report(run) {
  try {
    const [auto, alarm] = await Promise.all([autoSettings(), chrome.alarms.get(AUTO_ALARM)]);
    const state = {
      version: chrome.runtime.getManifest().version,
      auto: { enabled: auto.enabled, min: auto.min, max: auto.max, from: auto.from, to: auto.to },
      nextAt: auto.enabled ? (alarm?.scheduledTime ?? null) : null,
    };
    await api("/api/fb/report", { method: "POST", body: JSON.stringify(run ? { state, run } : { state }) });
  } catch {
    // Not connected or offline: the next report carries the news.
  }
}

/** Reports a run that is over, once. */
async function reportRun(crawl, problem = null) {
  if (!crawl || crawl.reported) return;
  crawl.reported = true;
  await store.set("crawl", crawl);
  const results = crawl.results ?? [];
  const total = (key) => results.reduce((sum, r) => sum + (r[key] ?? 0), 0);
  if (problem || crawl.stopped) live("crawl-stop", { detail: problem ?? "stopped" });
  else live("crawl-done", { n: total("added"), of: results.length });
  await report({
    kind: crawl.auto ? "auto" : "manual",
    startedAt: crawl.startedAt,
    finishedAt: crawl.finishedAt ?? Date.now(),
    visited: results.length,
    failed: results.filter((r) => r.error).length,
    added: total("added"),
    ordered: total("ordered"),
    replied: crawl.replied ?? 0,
    skippedOld: (crawl.skippedOld ?? 0) + results.filter((r) => r.old).length,
    seen: crawl.seen ?? 0,
    unchanged: crawl.unchanged ?? 0,
    stopped: Boolean(crawl.stopped),
    problem: problem ?? crawl.scanProblem ?? crawl.replyProblem ?? null,
  });
}

/** What a page needs to know about the run it is part of. */
async function view(crawl) {
  const conn = await store.get("conn");
  const results = crawl.results ?? [];
  return {
    stage: crawl.stage,
    auto: Boolean(crawl.auto),
    stopped: Boolean(crawl.stopped),
    finishedAt: crawl.finishedAt ?? null,
    index: crawl.index ?? 0,
    total: crawl.queue?.length ?? 0,
    current: crawl.stage === "posts" ? crawl.queue[crawl.index] : null,
    /** How far back the walk down the group must go (milliseconds); see fbScanDepth in the site. */
    scanTo: crawl.scanTo ?? null,
    adminUrl: conn ? `${conn.api}/admin/facebook` : null,
    summary: {
      seen: crawl.seen ?? 0,
      unchanged: crawl.unchanged ?? 0,
      scanProblem: crawl.scanProblem ?? null,
      visited: results.length,
      failed: results.filter((r) => r.error).length,
      withNew: results.filter((r) => r.added > 0).length,
      added: results.reduce((sum, r) => sum + (r.added ?? 0), 0),
      ordered: results.reduce((sum, r) => sum + (r.ordered ?? 0), 0),
      old: (crawl.skippedOld ?? 0) + results.filter((r) => r.old).length,
      replied: crawl.replied ?? 0,
      replyProblem: crawl.replyProblem ?? null,
    },
  };
}

async function finish(crawl, stopped = false) {
  crawl.stage = "done";
  crawl.stopped = stopped;
  crawl.finishedAt = Date.now();
  await store.set("crawl", crawl);
  if (crawl.auto) await chrome.alarms.clear(AUTO_WATCHDOG);
  // The number on the icon adds up over the runs nobody has looked at yet.
  const added = (crawl.results ?? []).reduce((sum, r) => sum + (r.added ?? 0), 0);
  const unseen = ((await store.get("unseen")) ?? 0) + added;
  await store.set("unseen", unseen);
  await chrome.action.setBadgeBackgroundColor({ color: "#1f5c3f" });
  await chrome.action.setBadgeText({ text: unseen > 0 ? String(unseen) : "" });
}

/** The tab of a run that is under way, or null when there is none (its tab may have gone with the browser). */
async function runningTab(crawl) {
  if (!crawl || crawl.stage === "done") return null;
  return chrome.tabs.get(crawl.tabId).catch(() => null);
}

/* ---------- automatic collecting ---------- */

const autoSettings = async () => ({ ...AUTO_DEFAULT, ...(await store.get("auto")) });

/** Whether this moment falls in the hours of the day the admin allowed (from 22 to 6 runs over midnight). */
function inHours(auto, date) {
  const hour = date.getHours();
  if (auto.from === auto.to % 24) return true;
  return auto.from < auto.to ? hour >= auto.from && hour < auto.to : hour >= auto.from || hour < auto.to;
}

/** When the next run starts: a different number of minutes each time, moved into the allowed hours. */
function nextTime(auto, minutes = auto.min + Math.random() * (auto.max - auto.min)) {
  const at = new Date(Date.now() + minutes * 60000);
  if (inHours(auto, at)) return at.getTime();
  const start = new Date(at);
  start.setMinutes(0, 0, 0);
  for (let i = 0; i < 24 && !inHours(auto, start); i++) start.setHours(start.getHours() + 1);
  // Not on the dot either.
  return start.getTime() + (1 + Math.random() * 19) * 60000;
}

/** Sets (or clears) the alarm for the next run. `minutes` overrides the usual interval, e.g. soon after Chrome starts. */
async function schedule(minutes) {
  const auto = await autoSettings();
  if (!auto.enabled) {
    await chrome.alarms.clear(AUTO_ALARM);
    chrome.power.releaseKeepAwake();
    await report();
    return null;
  }
  const at = nextTime(auto, minutes);
  await chrome.alarms.create(AUTO_ALARM, { when: at });
  // Facebook loads nothing into a window on a screen that is off, so the screen stays on while a run is near.
  // Overnight (the next run is hours away) it may go off as usual.
  if (auto.awake && at - Date.now() <= (auto.max + 5) * 60000) chrome.power.requestKeepAwake("display");
  else chrome.power.releaseKeepAwake();
  await report();
  return at;
}

/** After the browser or the extension starts: the alarm may be gone, and the screen request always is. */
async function restore(soon) {
  const auto = await autoSettings();
  if (!auto.enabled) return;
  if (soon || !(await chrome.alarms.get(AUTO_ALARM))) await schedule(soon ? 2 + Math.random() * 4 : undefined);
  else if (auto.awake) chrome.power.requestKeepAwake("display");
}

async function closeAutoWindow(crawl) {
  if (crawl?.auto && crawl.windowId != null) await chrome.windows.remove(crawl.windowId).catch(() => {});
}

/** Opens a small window of its own, next to the corner of the window the admin is using, without taking the keyboard. */
async function openWindow(url, focused = false) {
  const near = await chrome.windows.getLastFocused().catch(() => null);
  const place = { ...AUTO_WINDOW };
  if (near?.width && near?.height && near.state !== "minimized") {
    place.width = Math.min(AUTO_WINDOW.width, near.width);
    place.height = Math.min(AUTO_WINDOW.height, near.height);
    place.left = Math.max(0, (near.left ?? 0) + near.width - place.width);
    place.top = Math.max(0, (near.top ?? 0) + near.height - place.height);
  }
  try {
    return await chrome.windows.create({ url, type: "popup", focused, ...place });
  } catch {
    // The place we worked out is off the screen (another monitor was unplugged): let Chrome choose.
    return chrome.windows.create({ url, type: "popup", focused, ...AUTO_WINDOW });
  }
}

/** Starts a run by itself: the group in a window of its own. */
async function startAuto() {
  const list = await api("/api/fb/posts?run=auto");
  const win = await openWindow(groupNewestFirst(list.group));
  const crawl = { tabId: win.tabs[0].id, windowId: win.id, auto: true, stage: "scan", group: list.group, scanTo: list.scanTo ?? null, open: list.open, closed: list.closed, queue: [], index: 0, results: [], startedAt: Date.now() };
  await store.set("crawl", crawl);
  await armWatchdog(crawl);
}

/** The alarm went off: start a run, unless one is under way or the hour is not allowed. The next alarm is set either way. */
async function autoRun() {
  const auto = await autoSettings();
  if (!auto.enabled) return;
  await schedule();
  if (!inHours(auto, new Date())) return;
  const crawl = await store.get("crawl");
  if ((await runningTab(crawl)) || (await outboxTab(await store.get("outbox"))) || (await shareTab(await store.get("share")))) return;
  if (crawl && crawl.stage !== "done") await finish(crawl, true);
  try {
    await startAuto();
    await store.set("autoError", null);
  } catch (e) {
    await store.set("autoError", { at: Date.now(), error: e?.message ?? String(e) });
  }
}

/* ---------- messages to customers ("Готова за взимане") ---------- */

/** The tab of a round of messages that is under way, or null. */
async function outboxTab(outbox) {
  if (!outbox || outbox.done) return null;
  return chrome.tabs.get(outbox.tabId).catch(() => null);
}

/** Tells the site what happened to messages; the ones it could not be told about are kept and told next time. */
async function reportMessages(extra = []) {
  const waiting = [...((await store.get("unreported")) ?? []), ...extra];
  const left = [];
  for (const r of waiting) {
    try {
      await api("/api/fb/messages", { method: "POST", body: JSON.stringify(r) });
    } catch {
      left.push(r);
    }
  }
  await store.set("unreported", left.slice(-200));
  return left;
}

/** Which account Facebook is open with in this Chrome: nobody's, a person's, or another one the person switched to (a Page). */
async function facebookAccount() {
  const read = async (name) => (await chrome.cookies.get({ url: "https://www.facebook.com/", name }).catch(() => null))?.value ?? null;
  const [person, other] = await Promise.all([read("c_user"), read("i_user")]);
  return { person, other };
}

const hold = (why) => store.set("outboxHold", { until: Date.now() + OUTBOX_HOLD_MS, why });

/**
 * Asks the site for messages that wait and, when there are some and nothing else is being written, opens the first
 * person's page inside the group in a window of its own. fb.js writes the message there and asks for the next.
 * A run that is collecting is no obstacle: it has its own window and stands still between two posts meanwhile.
 * `pressed`: an admin pressed the button in this very Chrome, so the window opens in front.
 * Answers whether a round was started.
 */
let outboxStarting = false;
async function startOutbox(pressed = false) {
  // Asked from several places at once (the clock, the site's page, a window that closed): one round, one window.
  if (outboxStarting) return false;
  outboxStarting = true;
  try {
    return await openOutbox(pressed);
  } finally {
    outboxStarting = false;
  }
}

async function openOutbox(pressed) {
  if (!(await store.get("conn"))) return false;
  // A message that went out but could not be reported must not be written a second time.
  const unreported = new Set((await reportMessages()).map((r) => r.id));
  let list;
  try {
    // Asked also while something else is going on: it is how the site knows this Chrome is open.
    const answer = await api("/api/fb/messages");
    list = answer.messages.filter((m) => !unreported.has(m.id));
    if (answer.go && answer.go !== (await store.get("goSeen"))) {
      await store.set("goSeen", answer.go);
      await store.set("outboxHold", null);
      await store.set("saidBlocked", null);
    }
  } catch {
    return false;
  }
  if (!list.length) {
    await store.set("saidBlocked", null);
    return false;
  }
  if (await outboxTab(await store.get("outbox"))) return false;
  if (await shareTab(await store.get("share"))) {
    await liveBlocked("share");
    return false;
  }
  const { person, other } = await facebookAccount();
  if (!person) {
    await liveBlocked("signed-out");
    return false;
  }
  const held = await store.get("outboxHold");
  // Switched to another account since: that is what it was waiting for.
  if (held?.why === "as-page" && (await store.get("asPage"))?.account !== other) await store.set("outboxHold", null);
  else if (Date.now() < (held?.until ?? 0)) {
    await liveBlocked(held.why);
    return false;
  }
  // The window of the round before may still be showing its result.
  const last = await store.get("outbox");
  if (last?.windowId != null) await chrome.windows.remove(last.windowId).catch(() => {});
  let win;
  try {
    win = await openWindow(list[0].profileUrl, pressed);
  } catch {
    await liveBlocked("window");
    return false;
  }
  await store.set("saidBlocked", null);
  const startedAt = Date.now();
  await store.set("outbox", { tabId: win.tabs[0].id, windowId: win.id, list, index: 0, sent: 0, failed: 0, startedAt, done: false });
  live("msg-start", { of: list.length });
  live("msg-open", { name: list[0].name, n: 1, of: list.length });
  await chrome.alarms.create(OUTBOX_WATCHDOG, { when: startedAt + OUTBOX_MAX_RUN_MS });
  await armWatchdog(await store.get("crawl"));
  return true;
}

async function endOutbox(outbox, close) {
  outbox.done = true;
  await store.set("outbox", outbox);
  await chrome.alarms.clear(OUTBOX_WATCHDOG);
  if (close && outbox.windowId != null) await chrome.windows.remove(outbox.windowId).catch(() => {});
}

/** The site is asked every 15 seconds, so a button pressed on a phone still reaches this browser. */
async function watchOutbox() {
  // An alarm left by an older version rings more rarely: it is set anew.
  if ((await chrome.alarms.get(OUTBOX_ALARM))?.periodInMinutes !== OUTBOX_EVERY_MINUTES) await chrome.alarms.create(OUTBOX_ALARM, { delayInMinutes: 1, periodInMinutes: OUTBOX_EVERY_MINUTES });
}

/* ---------- posts of products in the group („Публикувай в групата“ in the site's admin) ---------- */

/** The tab of a post being put up, or null. */
async function shareTab(share) {
  if (!share || share.done) return null;
  return chrome.tabs.get(share.tabId).catch(() => null);
}

/** Something already runs in a window of the extension's own: collecting, messages or a post. One at a time. */
async function busy() {
  const [crawl, outbox, share] = await Promise.all([store.get("crawl"), store.get("outbox"), store.get("share")]);
  return Boolean((await runningTab(crawl)) || (await outboxTab(outbox)) || (await shareTab(share)));
}

/** Tells the site how posts ended; the ones it could not be told about are kept and told next time. */
async function reportShares(extra = []) {
  const waiting = [...((await store.get("shareUnreported")) ?? []), ...extra];
  const left = [];
  for (const r of waiting) {
    try {
      await api("/api/fb/shares", { method: "POST", body: JSON.stringify(r) });
    } catch {
      left.push(r);
    }
  }
  await store.set("shareUnreported", left.slice(-50));
  return left;
}

/**
 * Asks the site for the next product to put up and, when there is one and nothing else is going on, opens the group
 * in a window of its own. fb.js writes the post there. The site hands out one post at a time, minutes apart.
 */
async function startShare() {
  if (!(await store.get("conn"))) return;
  if (await busy()) return;
  const unreported = new Set((await reportShares()).map((r) => r.id));
  let answer;
  try {
    answer = await api("/api/fb/shares");
  } catch {
    return;
  }
  const job = answer.share;
  if (!job || unreported.has(job.id)) return;
  const win = await openWindow(answer.group);
  const startedAt = Date.now();
  await store.set("share", { tabId: win.tabs[0].id, windowId: win.id, job, startedAt, done: false });
  live("share-start", { name: job.name });
  await chrome.alarms.create(SHARE_WATCHDOG, { when: startedAt + SHARE_MAX_RUN_MS });
}

async function endShare(share, close) {
  share.done = true;
  await store.set("share", share);
  await chrome.alarms.clear(SHARE_WATCHDOG);
  if (close && share.windowId != null) await chrome.windows.remove(share.windowId).catch(() => {});
}

/** The photo of the post, read from the site here (the page on Facebook cannot reach it) and handed over as data. */
async function photoOf(job) {
  const conn = await store.get("conn");
  if (!conn) throw new Error("not-connected");
  let response;
  try {
    response = await fetch(conn.api + job.photo, { headers: { Authorization: `Bearer ${conn.token}`, Accept: "image/jpeg,image/png,image/*" } });
  } catch {
    throw new Error("offline");
  }
  if (!response.ok) throw new Error("photo-failed");
  const type = (response.headers.get("Content-Type") ?? "image/jpeg").split(";")[0].trim();
  if (!/^image\/(jpeg|png|webp|gif)$/.test(type)) throw new Error("photo-failed");
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const name = type === "image/png" ? job.fileName.replace(/\.jpg$/, ".png") : job.fileName;
  return { name, type, data: btoa(binary) };
}

/** Work that may wait: messages to customers first, then posts. */
async function startWork() {
  await startOutbox();
  await startShare();
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === AUTO_ALARM) return autoRun();
  if (alarm.name === OUTBOX_ALARM) {
    await startWork();
    // And once more before the clock rings again. Shorter than the time after which Chrome puts this script to sleep.
    await new Promise((r) => setTimeout(r, OUTBOX_SECOND_LOOK_MS));
    return startOutbox();
  }
  if (alarm.name === SHARE_WATCHDOG) {
    const share = await store.get("share");
    if (share && !share.done) {
      await endShare(share, true);
      live("share-failed", { name: share.job.name, detail: "timeout" });
      await reportShares([{ id: share.job.id, outcome: "timeout" }]);
    }
    return;
  }
  if (alarm.name === OUTBOX_WATCHDOG) {
    const outbox = await store.get("outbox");
    if (outbox && !outbox.done) {
      live("msg-late");
      await endOutbox(outbox, true);
      await startOutbox();
    }
    return;
  }
  if (alarm.name !== AUTO_WATCHDOG) return;
  const crawl = await store.get("crawl");
  if (!crawl?.auto || crawl.stage === "done") return;
  await finish(crawl, true);
  await closeAutoWindow(crawl);
  await store.set("autoError", { at: Date.now(), error: "stuck" });
  await reportRun(crawl, "stuck");
});

chrome.runtime.onStartup.addListener(async () => {
  // A run cut short by closing the browser: its tab is gone, and its number may now belong to another tab.
  const crawl = await store.get("crawl");
  if (crawl && crawl.stage !== "done") await finish(crawl, true);
  const outbox = await store.get("outbox");
  if (outbox && !outbox.done) await endOutbox(outbox, false);
  // A post cut short by closing the browser: the site decides whether it may be up already.
  const share = await store.get("share");
  if (share && !share.done) {
    await endShare(share, false);
    await reportShares([{ id: share.job.id, outcome: "stopped" }]);
  }
  await watchOutbox();
  live("start");
  await restore(true);
});
chrome.runtime.onInstalled.addListener(async () => {
  await watchOutbox();
  // A new version: the waits of the old one do not count, and the site learns the number at once.
  await store.set("outboxHold", null);
  await store.set("saidBlocked", null);
  await report();
  live("start");
  await restore(false);
});

/* ---------- messages from the pages and the popup ---------- */

const whole = (value, low, high, fallback) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(high, Math.max(low, n)) : fallback;
};

const handlers = {
  /** site.js: the admin opened Админ → От Facebook, which carries the key. */
  async connect({ api: origin, token }) {
    if (!/^https?:\/\/[^/]+$/.test(origin ?? "") || !/^[0-9a-f]{64}$/.test(token ?? "")) throw new Error("bad-key");
    await store.set("conn", { api: origin, token });
    await watchOutbox();
    await report();
    return { version: chrome.runtime.getManifest().version };
  },

  /** The site's „Разширението в Chrome“: Chrome's own page of this extension, where it is switched off and on. */
  async openExtensions() {
    await chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` });
    return {};
  },

  async status() {
    const [conn, crawl, auto, alarm, autoError, outbox] = await Promise.all([store.get("conn"), store.get("crawl"), autoSettings(), chrome.alarms.get(AUTO_ALARM), store.get("autoError"), store.get("outbox")]);
    return {
      connected: Boolean(conn),
      api: conn?.api ?? null,
      version: chrome.runtime.getManifest().version,
      crawl: crawl ? await view(crawl) : null,
      outbox: outbox ? { done: Boolean(outbox.done), index: outbox.index, total: outbox.list.length, sent: outbox.sent, failed: outbox.failed } : null,
      auto,
      autoNext: auto.enabled ? (alarm?.scheduledTime ?? null) : null,
      autoError,
    };
  },

  /** The popup: automatic collecting switched on or off, or its numbers changed. Every change picks a new moment. */
  async setAuto({ auto }) {
    const min = whole(auto?.min, 10, 235, AUTO_DEFAULT.min);
    const next = {
      enabled: Boolean(auto?.enabled),
      min,
      // At least five minutes apart, so two runs never come at the same interval.
      max: Math.max(min + 5, whole(auto?.max, 15, 240, AUTO_DEFAULT.max)),
      from: whole(auto?.from, 0, 23, AUTO_DEFAULT.from),
      to: whole(auto?.to, 1, 24, AUTO_DEFAULT.to),
      awake: Boolean(auto?.awake),
    };
    if (next.enabled && !(await store.get("conn"))) throw new Error("not-connected");
    await store.set("auto", next);
    await store.set("autoError", null);
    return { auto: next, autoNext: await schedule() };
  },

  /** fb.js on every Facebook page load: is this the tab that walks through the posts? */
  async hello(_message, sender) {
    const [crawl, outbox, share] = await Promise.all([store.get("crawl"), store.get("outbox"), store.get("share")]);
    const mine = crawl && sender.tab && crawl.tabId === sender.tab.id;
    // Or the window that writes to customers: this page is the person the next message is for.
    const writing = outbox && !outbox.done && sender.tab && outbox.tabId === sender.tab.id;
    // Or the window that puts a product up in the group.
    const posting = share && !share.done && sender.tab && share.tabId === sender.tab.id;
    return {
      crawl: mine ? await view(crawl) : null,
      message: writing ? outbox.list[outbox.index] : null,
      position: writing ? { index: outbox.index, total: outbox.list.length } : null,
      share: posting ? share.job : null,
    };
  },

  /** site.js saw products waiting to go up in the group (the admin just pressed „Публикувай в групата“). */
  async share() {
    await startShare();
    return {};
  },

  /** fb.js in the window of a post: the photo to attach. */
  async sharePhoto(_message, sender) {
    const share = await store.get("share");
    if (!share || share.done || !sender.tab || share.tabId !== sender.tab.id) throw new Error("no-share");
    return { photo: await photoOf(share.job) };
  },

  /**
   * fb.js is about to press „Публикуване“. The site must know first (it then never hands the post out again, so a
   * reload or a crash cannot put it up twice); when it cannot be told, nothing is published.
   */
  async sharePosting({ id }, sender) {
    const share = await store.get("share");
    if (!share || share.done || !sender.tab || share.tabId !== sender.tab.id || share.job.id !== id) throw new Error("no-share");
    await api("/api/fb/shares", { method: "POST", body: JSON.stringify({ id, outcome: "posting" }) });
    return {};
  },

  /** fb.js put the post up (or could not): tell the site. The window closes after it showed the result. */
  async shareDone({ id, outcome, postUrl, detail }, sender) {
    const share = await store.get("share");
    if (!share || !sender.tab || share.tabId !== sender.tab.id || share.job.id !== id) return {};
    const report = { id, outcome };
    if (postUrl) report.postUrl = String(postUrl).slice(0, 300);
    if (detail) report.detail = String(detail).slice(0, 120);
    live(outcome === "posted" ? "share-done" : "share-failed", { name: share.job.name, detail: outcome === "posted" ? "" : outcome });
    await reportShares([report]);
    await endShare(share, false);
    return {};
  },

  /** The window of a post showed its result, or "Спри" was pressed in it. */
  async shareClose({ keep }, sender) {
    const share = await store.get("share");
    if (!share || !sender.tab || share.tabId !== sender.tab.id) return {};
    await endShare(share, !keep);
    if (!keep) await startOutbox();
    return {};
  },

  /** site.js saw that messages wait (the admin just pressed "Готова за взимане"), or the popup asked. */
  async outbox() {
    await startOutbox(true);
    return {};
  },

  /** fb.js in the window that writes to customers: the step it is at, for „Какво прави ботът сега“. */
  async step({ code, detail }, sender) {
    const outbox = await store.get("outbox");
    if (!outbox || outbox.done || !sender.tab || outbox.tabId !== sender.tab.id || !/^msg-[a-z]{3,12}$/.test(code ?? "")) return {};
    live(code, { name: outbox.list[outbox.index]?.name, n: outbox.index + 1, of: outbox.list.length, detail });
    return {};
  },

  /** fb.js wrote one message (or could not): tell the site, and hand over the next person. */
  async messageDone({ id, outcome, detail }, sender) {
    const outbox = await store.get("outbox");
    if (!outbox || outbox.done || !sender.tab || outbox.tabId !== sender.tab.id) return { next: null };
    if (outbox.list[outbox.index]?.id !== id) return { next: null };
    const person = { name: outbox.list[outbox.index].name, n: outbox.index + 1, of: outbox.list.length };
    const { other } = await facebookAccount();
    const wroteAs = (await store.get("wroteAs")) ?? [];
    // No "Съобщение" button, and Facebook is open with an account that never wrote to anybody: most likely a Page, which
    // cannot write to people at all. Nobody is marked as failed; the messages wait for the admin to switch to their own
    // profile. Met a second time on the same message (the admin asked to go on), it counts as the person's own setting.
    if ((outcome === "no-button" || outcome === "not-loaded") && other && !wroteAs.includes(other)) {
      const met = await store.get("asPage");
      if (met?.account !== other || met?.message !== id) {
        await store.set("asPage", { account: other, message: id });
        await hold("as-page");
        await endOutbox(outbox, false);
        await liveBlocked("as-page");
        return { next: null, waits: "as-page", sent: outbox.sent, failed: outbox.failed };
      }
    }
    const note = detail ? String(detail).slice(0, 120) : "";
    await reportMessages([note ? { id, outcome, detail: note } : { id, outcome }]);
    if (outcome === "sent") {
      outbox.sent += 1;
      live("msg-sent", person);
      if (other && !wroteAs.includes(other)) await store.set("wroteAs", [...wroteAs, other].slice(-10));
    } else {
      outbox.failed += 1;
      live("msg-failed", { ...person, detail: note ? `${outcome} (${note})` : outcome });
    }
    outbox.index += 1;
    const more = outbox.index < outbox.list.length && outcome !== "not-sent";
    if (!more) {
      await endOutbox(outbox, false);
      live("msg-done", { n: outbox.sent, of: outbox.sent + outbox.failed });
    } else await store.set("outbox", outbox);
    // Facebook refusing a message ends the round: the rest wait for a later one instead of piling up refusals.
    if (outcome === "not-sent") {
      await hold("refused");
      if (outbox.index < outbox.list.length) await liveBlocked("refused");
    }
    const pauseMs = outboxPause();
    if (more) {
      await chrome.alarms.create(OUTBOX_WATCHDOG, { when: Date.now() + OUTBOX_MAX_RUN_MS });
      await armWatchdog(await store.get("crawl"));
      live("msg-pause", { n: Math.round(pauseMs / 1000) });
    }
    return { next: more ? outbox.list[outbox.index] : null, pauseMs, sent: outbox.sent, failed: outbox.failed };
  },

  /** fb.js is about to open the next person's page. */
  async messageNext(_message, sender) {
    const outbox = await store.get("outbox");
    if (!outbox || outbox.done || !sender.tab || outbox.tabId !== sender.tab.id) return {};
    live("msg-open", { name: outbox.list[outbox.index].name, n: outbox.index + 1, of: outbox.list.length });
    return {};
  },

  /** The window that wrote to customers showed its result, or "Спри" was pressed in it. */
  async outboxClose({ keep }, sender) {
    const outbox = await store.get("outbox");
    if (!outbox || !sender.tab || outbox.tabId !== sender.tab.id) return {};
    await endOutbox(outbox, !keep);
    // "Спри" was pressed: the next check, seconds from now, must not start it all over.
    if (keep) {
      await hold("stopped");
      await liveBlocked("stopped");
    }
    // More people than one round takes (the site hands out ten at a time): the next ones follow at once.
    if (!keep && !(await startOutbox())) await startShare();
    return {};
  },

  /**
   * A run is about to open its next post: customers come first. While messages wait (or are being written) the run's
   * page stands still and asks again every few seconds.
   */
  async messagesFirst(_message, sender) {
    const crawl = await store.get("crawl");
    if (!crawl || crawl.stage !== "posts" || !sender.tab || crawl.tabId !== sender.tab.id) return { wait: false };
    const wait = Boolean(await outboxTab(await store.get("outbox"))) || (await startOutbox());
    if (wait) await armWatchdog(crawl);
    return { wait };
  },

  async collectOne({ post }) {
    const conn = await store.get("conn");
    const startedAt = Date.now();
    // Opened and asked for by a person: taken whatever its date.
    const result = await ingest({ ...post, crawl: false });
    await report({ kind: "post", startedAt, finishedAt: Date.now(), visited: 1, failed: 0, added: result.added ?? 0, ordered: result.ordered ?? 0, replied: 0, skippedOld: 0, stopped: false, problem: null });
    return { result, adminUrl: conn.api + result.adminPath };
  },

  /** The page of a run showed how it ended (or why it stopped): the site gets the run's numbers. */
  async runDone({ problem }, sender) {
    const crawl = await store.get("crawl");
    if (!crawl || !sender.tab || crawl.tabId !== sender.tab.id) return {};
    if (crawl.stage !== "done") await finish(crawl, true);
    await reportRun(crawl, problem ?? null);
    return {};
  },

  async startCrawl() {
    const running = await store.get("crawl");
    const tab = await runningTab(running);
    if (tab) {
      // Already under way (by hand or by itself): bring it forward instead of starting a second one.
      await chrome.tabs.update(tab.id, { active: true });
      await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
      return {};
    }
    if ((await outboxTab(await store.get("outbox"))) || (await shareTab(await store.get("share")))) throw new Error("busy");
    const list = await api("/api/fb/posts");
    const fresh = await chrome.tabs.create({ url: groupNewestFirst(list.group), active: true });
    await store.set("crawl", { tabId: fresh.id, stage: "scan", group: list.group, scanTo: list.scanTo ?? null, open: list.open, closed: list.closed, queue: [], index: 0, results: [], startedAt: Date.now() });
    return {};
  },

  /** Still walking down the group (a page says so every few seconds): an automatic run is not stuck. */
  async scanning({ count }, sender) {
    const crawl = await store.get("crawl");
    if (crawl && sender.tab && crawl.tabId === sender.tab.id && crawl.stage === "scan") {
      await armWatchdog(crawl);
      live("scan", { n: count ?? 0 });
    }
    return {};
  },

  /**
   * The walk down the group met these posts (with their dates and numbers of comments); `complete` says it got as
   * far back as the site asked. The site answers which ones to open.
   */
  async scanned({ posts, complete, problem }) {
    const crawl = await store.get("crawl");
    if (!crawl || crawl.stage !== "scan") throw new Error("no-run");
    // The site knows which posts are stopped, which are outside the days collecting covers and which have no new comments.
    const found = (posts ?? []).filter((p) => p?.fbId && p.url).map((p) => ({ fbId: p.fbId, url: p.url, stamp: p.stamp ?? "", comments: Number.isInteger(p.comments) ? p.comments : null }));
    let answer;
    try {
      answer = await api("/api/fb/queue", { method: "POST", body: JSON.stringify({ posts: found, complete: Boolean(complete) }) });
    } catch (e) {
      await finish(crawl, true);
      throw e;
    }
    crawl.queue = answer.queue.slice(0, MAX_POSTS);
    crawl.skippedOld = answer.old ?? 0;
    crawl.seen = found.length;
    crawl.unchanged = answer.unchanged ?? 0;
    crawl.scanProblem = complete ? null : (problem ?? "scan-short");
    await armWatchdog(crawl);
    crawl.index = 0;
    crawl.stage = "posts";
    if (crawl.queue.length === 0) await finish(crawl);
    else {
      await store.set("crawl", crawl);
      live("post", { n: 1, of: crawl.queue.length });
    }
    return { crawl: await view(crawl) };
  },

  /** One post was read (or could not be): send it to the site and move on. */
  async collected({ fbId, post, error }) {
    const crawl = await store.get("crawl");
    if (!crawl || crawl.stage !== "posts") throw new Error("no-run");
    if (crawl.queue[crawl.index]?.fbId !== fbId) return { crawl: await view(crawl) };
    const result = { fbId };
    let reply = null;
    if (post) {
      try {
        // With the number of comments the group showed under it: the next run opens it only when that changes.
        const comments = crawl.queue[crawl.index].comments;
        const saved = await ingest({ ...post, crawl: true, fbComments: Number.isInteger(comments) ? comments : null });
        // A post from before the day collecting starts (the site judged it by its date): left alone, not a failure.
        if (saved.old) result.old = true;
        result.added = saved.added;
        result.ordered = saved.ordered ?? 0;
        result.pending = saved.pending;
        // The site's limit on answers counts for the whole run, and one answer Facebook refused ends them for the run.
        const left = saved.reply ? saved.reply.max - (crawl.replied ?? 0) : 0;
        if (left > 0 && !crawl.replyProblem) reply = { ...saved.reply, max: left };
      } catch (e) {
        // Without the site there is no point in opening the remaining posts.
        if (["offline", "unauthorized", "not-connected"].includes(e.message)) {
          await finish(crawl, true);
          throw e;
        }
        result.error = e.message;
      }
    } else {
      result.error = error ?? "unknown";
    }
    crawl.results.push(result);
    if (result.error) live("post-failed", { n: crawl.index + 1, detail: result.error });
    crawl.index += 1;
    if (crawl.index >= crawl.queue.length) await finish(crawl);
    else {
      await store.set("crawl", crawl);
      await armWatchdog(crawl);
      live("post", { n: crawl.index + 1, of: crawl.queue.length });
    }
    return { crawl: await view(crawl), reply };
  },

  /** The page answered some comments (ids also holds ones it found answered already): tell the site, count them. */
  async replied({ fbId, ids, sent, problem }, sender) {
    if (ids?.length > 0) await api("/api/fb/replied", { method: "POST", body: JSON.stringify({ fbId, ids }) });
    const crawl = await store.get("crawl");
    if (!crawl || !sender.tab || crawl.tabId !== sender.tab.id) return { crawl: null };
    crawl.replied = (crawl.replied ?? 0) + (sent ?? 0);
    if (problem) crawl.replyProblem = problem;
    await store.set("crawl", crawl);
    return { crawl: await view(crawl) };
  },

  async stopCrawl() {
    const crawl = await store.get("crawl");
    if (!crawl) return { crawl: null };
    if (crawl.stage !== "done") await finish(crawl, true);
    return { crawl: await view(crawl) };
  },

  /**
   * The page of a run cannot be seen (covered, minimised), so Facebook loads nothing into it and it waits.
   * A run that started by itself brings its window forward, but only while nobody is using the computer:
   * taking the keyboard from someone who is typing would send their keys to Facebook.
   */
  /**
   * The page of a run tried every way to put its text into a field and none worked while its window was behind
   * another one. This is the last thing to try before giving the message up, so the window comes forward at once:
   * the page checks that nothing but its own text is in the field before it sends.
   */
  async focusMe(_message, sender) {
    const [crawl, outbox, share] = await Promise.all([store.get("crawl"), store.get("outbox"), store.get("share")]);
    const mine = (job) => job && sender.tab && job.tabId === sender.tab.id;
    if (!mine(crawl) && !mine(outbox) && !mine(share)) return {};
    await chrome.tabs.update(sender.tab.id, { active: true }).catch(() => {});
    await chrome.windows.update(sender.tab.windowId, { focused: true, state: "normal" }).catch(() => {});
    return {};
  },

  async hidden(_message, sender) {
    const [crawl, outbox, share] = await Promise.all([store.get("crawl"), store.get("outbox"), store.get("share")]);
    const own = (job) => job && sender.tab && job.tabId === sender.tab.id && job.windowId != null;
    const windowId =
      own(crawl) && crawl.auto && crawl.stage !== "done" ? crawl.windowId : own(outbox) && !outbox.done ? outbox.windowId : own(share) && !share.done ? share.windowId : null;
    if (windowId == null) return {};
    const writing = own(outbox) && !outbox.done;
    // The run that collects gives way to the window that writes to customers.
    if (!writing && own(crawl) && (await outboxTab(outbox))) return {};
    const state = await chrome.idle.queryState(15);
    // Messages an admin asked for do not wait for the computer to be free: people wait for them.
    if (writing) live("msg-hidden", { detail: state === "locked" ? "locked" : "covered" });
    if (state === "idle" || (writing && state !== "locked")) await chrome.windows.update(windowId, { focused: true, state: "normal" }).catch(() => {});
    return { state };
  },

  /** The page of an automatic run showed its result: the window is no longer needed. */
  async autoClose(_message, sender) {
    const crawl = await store.get("crawl");
    if (!crawl?.auto || !sender.tab || crawl.tabId !== sender.tab.id) return {};
    if (crawl.stage !== "done") await finish(crawl, true);
    await closeAutoWindow(crawl);
    // Orders marked ready in the meantime: their messages go out now, then posts waiting for the group.
    await startWork();
    return {};
  },

  /** The popup was opened: the number on the icon has been seen. */
  async seen() {
    await store.set("unseen", 0);
    await chrome.action.setBadgeText({ text: "" });
    return {};
  },
};

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const handler = handlers[message?.type];
  if (!handler) return false;
  handler(message, sender).then(
    (result) => reply({ ok: true, ...result }),
    (e) => reply({ ok: false, error: e?.message ?? String(e) }),
  );
  return true;
});

// Closing the tab in the middle ends the run.
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const crawl = await store.get("crawl");
  if (crawl && crawl.tabId === tabId && crawl.stage !== "done") {
    await finish(crawl, true);
    await reportRun(crawl);
  }
  const outbox = await store.get("outbox");
  if (outbox && outbox.tabId === tabId && !outbox.done) {
    await endOutbox(outbox, false);
    await hold("closed");
    await liveBlocked("closed");
  }
  const share = await store.get("share");
  if (share && share.tabId === tabId && !share.done) {
    await endShare(share, false);
    await reportShares([{ id: share.job.id, outcome: "stopped" }]);
  }
});
