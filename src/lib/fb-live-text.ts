/**
 * What the bot (the browser extension) says it is doing, step by step, in the admin's words. The extension sends short
 * codes (extension/background.js, `live`), the site keeps them (lib/fb-live.ts) and the window „Какво прави ботът
 * сега“ shows them. The words are here, so they can change without installing the extension again.
 */

/** Why a message was not written, by the code the extension reports (extension/scrape.js). */
export const MESSAGE_PROBLEMS: Record<string, string> = {
  "no-button": "на страницата на човека няма бутон „Съобщение“ (не приема съобщения от този профил)",
  "not-allowed": "човекът приема съобщения само от приятели във Facebook. Отговори му под коментара или му се обади",
  "not-loaded": "страницата на човека не се зареди",
  "no-box": "чатът не се отвори",
  "wrong-person": "отвори се чат с друго име, затова нищо не е написано",
  draft: "в чата вече има започнато съобщение",
  "no-type": "текстът не можа да се напише в чата",
  "no-focus": "текстът не можа да се напише, защото прозорецът на бота остана зад друг прозорец",
  "no-send": "бутонът за изпращане не се появи",
  "not-sent": "Facebook не прие съобщението",
  "no-profile": "профилът в групата не се отвори",
  timeout: "страницата не се зареди навреме",
  unsure: "страницата се презареди по средата, провери в чата дали е тръгнало",
};

/** Why nothing is being written although messages wait. */
const BLOCKED: Record<string, string> = {
  "signed-out": "В Chrome с разширението никой не е влязъл във Facebook. Влез в профила си и съобщенията тръгват сами.",
  "as-page":
    "Facebook в този Chrome изглежда отворен като Страница, а от Страница не може да се пише на хора. Превключи към личния си профил (снимката горе вдясно във Facebook). Съобщенията не са изгубени и чакат.",
  share: "Първо довършва поста в групата, после пише на хората.",
  refused: "Facebook отказа съобщение. Изчаква 15 минути, за да не ограничат профила. „Пиши сега“ го пуска веднага.",
  stopped: "Някой натисна „Спри“ в прозореца на бота. Изчаква 15 минути. „Пиши сега“ го пуска веднага.",
  closed: "Някой затвори прозореца на бота, докато пишеше. Изчаква 15 минути. „Пиши сега“ го пуска веднага.",
  window: "Chrome не позволи да се отвори прозорец. Рестартирай Chrome.",
};

const CRAWL_PROBLEMS: Record<string, string> = {
  stuck: "не приключи навреме",
  offline: "няма връзка със сайта",
  unauthorized: "сайтът не прие ключа на разширението",
  "no-post": "постът не се отвори (изтрит или недостъпен)",
  timeout: "постът не се зареди навреме",
  "no-feed": "групата не се отвори",
  "no-sort": "групата не се подреди по нови публикации",
  "scan-short": "Facebook спря да зарежда групата",
  stopped: "спряно от човек",
};

export type FbLiveData = { name?: string; n?: number; of?: number; detail?: string };
/** work: something is under way; ok: a step ended well; warn: waits for something; error: something went wrong; rest: nothing to do. */
export type FbLiveTone = "work" | "ok" | "warn" | "error" | "rest";

const pieces = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** The code in "no-button (page 1, …)", and what follows it. */
const split = (detail = "") => {
  const at = detail.indexOf(" (");
  return at < 0 ? { code: detail, more: "" } : { code: detail.slice(0, at), more: detail.slice(at + 2).replace(/\)$/, "") };
};

export function fbLiveText(code: string, d: FbLiveData): { text: string; more?: string; tone: FbLiveTone } {
  const who = d.name ?? "човека";
  const at = d.n && d.of ? `${d.n} от ${d.of} · ` : "";
  const { code: why, more } = split(d.detail);
  const work = (text: string) => ({ text, tone: "work" as const });
  switch (code) {
    case "start":
      return { text: "Chrome с разширението се отвори и ботът е на линия.", tone: "ok" };
    case "msg-start":
      return work(`Започвам да пиша на ${pieces(d.of ?? 1, "човек", "души")}.`);
    case "msg-open":
      return work(`${at}${who}: отварям страницата.`);
    case "msg-hidden":
      return {
        text: why === "locked" ? "Екранът на компютъра е заключен, затова Facebook не зарежда. Чакам да се отключи." : "Прозорецът на бота е закрит от друг прозорец. Изкарвам го отпред.",
        tone: "warn",
      };
    case "msg-button":
      return work(`${at}${who}: търся бутона „Съобщение“.`);
    case "msg-reload":
      return { text: `${at}${who}: бутонът „Съобщение“ не се появи, презареждам страницата.`, tone: "warn" };
    case "msg-chat":
      return work(`${at}${who}: отварям чата.`);
    case "msg-type":
      return work(`${at}${who}: пиша текста.`);
    case "msg-send":
      return work(`${at}${who}: натискам „Изпрати“ и чакам Facebook да го приеме.`);
    case "msg-sent":
      return { text: `${at}${who}: изпратено.`, tone: "ok" };
    case "msg-failed":
      return { text: `${at}${who}: не е изпратено, ${MESSAGE_PROBLEMS[why] ?? `грешка „${why}“`}.`, more, tone: "error" };
    case "msg-pause":
      return work(`Изчаквам ${pieces(d.n ?? 0, "секунда", "секунди")} преди следващия човек, за да не ни ограничи Facebook.`);
    case "msg-done":
      return { text: `Готово с писането: изпратени ${d.n ?? 0}${(d.of ?? 0) > (d.n ?? 0) ? `, неуспешни ${(d.of ?? 0) - (d.n ?? 0)}` : ""}.`, tone: (d.n ?? 0) > 0 || !d.of ? "ok" : "error" };
    case "msg-late":
      return { text: "Писането се забави твърде много. Затварям прозореца и започвам отначало.", tone: "warn" };
    case "blocked":
      return { text: BLOCKED[why] ?? `Не мога да пиша сега (${why}).`, tone: why === "share" ? "warn" : "error" };
    case "scan":
      return work(`Минавам през групата: видях ${pieces(d.n ?? 0, "пост", "поста")}.`);
    case "post":
      return work(`Чета коментарите: пост ${d.n ?? 1} от ${d.of ?? 1}.`);
    case "post-failed":
      return { text: `Пост ${d.n ?? ""} не се прочете: ${CRAWL_PROBLEMS[why] ?? why}.`, tone: "error" };
    case "crawl-done":
      return { text: `Събирането приключи: ${pieces(d.n ?? 0, "нова заявка", "нови заявки")} от ${pieces(d.of ?? 0, "отворен пост", "отворени поста")}.`, tone: "ok" };
    case "crawl-stop":
      return { text: `Събирането спря${why ? `: ${CRAWL_PROBLEMS[why] ?? why}` : ""}.`, tone: why === "stopped" ? "warn" : "error" };
    case "share-start":
      return work(`Публикувам в групата: ${d.name ?? "продукт"}.`);
    case "share-done":
      return { text: `Публикувано в групата: ${d.name ?? "продукт"}.`, tone: "ok" };
    case "share-failed":
      return { text: `Не се публикува: ${d.name ?? "продукт"}. Виж причината в „Постове“.`, more: d.detail, tone: "error" };
    case "go":
      return { text: "Натиснато е „Пиши сега“.", tone: "work" };
    default:
      return { text: code, tone: "work" };
  }
}

/** Steps after which nothing more is under way. */
export const FB_LIVE_OVER = new Set(["start", "msg-done", "msg-late", "crawl-done", "crawl-stop", "share-done", "share-failed", "go"]);

export type FbLiveEvent = { id: number; code: string; data: FbLiveData; at: number };
/** What the window asks the site for every second or two. */
export type FbLiveState = {
  now: number;
  /** When the extension last asked the site for work; null: never since this is counted. */
  seenAt: number | null;
  version: string | null;
  paused: boolean;
  waiting: number;
  failed: number;
  /** Of the failed ones, how many can be written again: not those that may have gone out already ("unsure"). */
  again: number;
  /** Newest first. */
  events: FbLiveEvent[];
};
