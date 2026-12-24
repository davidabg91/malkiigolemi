import "server-only";
import { and, asc, count, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, max, ne, not, notInArray, or, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { createHmac, randomBytes } from "node:crypto";
import { db } from "@/db";
import { letterOptouts, letters, letterSends, orders, settings, type Letter } from "@/db/schema";
import { letterContent, type LetterContent } from "./letter-mail";
import {
  currentLetterDay,
  LETTER_LEAST_PRODUCTS,
  LETTER_ORDER_DAYS,
  letterAddress,
  mayBegin,
  nextLetterDay,
  NO_PICKS,
  parseLetterSettings,
  sendingHours,
  type LetterAudience,
  type LetterPicks,
  type LetterSettings,
} from "./letter-plan";
import { chooseNow, type LetterChoice } from "./letter-products";
import { mailConfigured, openBulkMail } from "./mail";
import { whenFree } from "./stock";
import { awaitingPaymentSql } from "./stripe";

/**
 * The weekly letter to everyone who has left an e-mail on an order (Админ → Седмично писмо): whom it goes to, sending
 * it in portions, unsubscribing, and what it brought. A job every ten minutes (api/cron/letter) calls runLetter.
 *
 * There is no list of addresses. Each Tuesday they are read anew from the orders, so an address whose orders are deleted
 * drops out by itself, and the letter keeps one only until it is sent.
 */

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const MINUTE = 60_000;
const DAY = 86_400_000;

// ── settings

const KEY = "letter";

export async function getLetterSettings(from: Pick<typeof db, "select"> = db): Promise<LetterSettings> {
  const [row] = await from.select().from(settings).where(eq(settings.key, KEY)).limit(1);
  try {
    return parseLetterSettings(row ? JSON.parse(row.value) : null);
  } catch {
    return parseLetterSettings(null);
  }
}

/** Saving whom the letter goes to drops this, so the privacy page says the same at once. */
export const LETTER_TAG = "letter";

/** Whom it goes to, for the privacy page. */
export async function letterAudience(): Promise<LetterAudience> {
  "use cache";
  cacheLife("hours");
  cacheTag(LETTER_TAG);
  return (await getLetterSettings()).audience;
}

/** Changes only the given settings, so that two screens saved at once do not undo each other. */
export async function saveLetterSettings(patch: Partial<LetterSettings>, to: Pick<typeof db, "insert"> = db) {
  const value = JSON.stringify(patch);
  await to
    .insert(settings)
    .values({ key: KEY, value })
    // In a JSON patch null takes the key away, which here means the same: chosen by itself.
    .onConflictDoUpdate({ target: settings.key, set: { value: sql`json_patch(${settings.value}, ${value})` } });
}

// ── who

/**
 * The key of the hashes below, made once and kept in the database. Not SESSION_SECRET: were that ever changed, everyone
 * who has unsubscribed would look like a stranger and get letters again.
 */
let secret: string | undefined;
async function letterSecret() {
  if (secret) return secret;
  const key = "letter_key";
  await db.insert(settings).values({ key, value: randomBytes(32).toString("hex") }).onConflictDoNothing();
  const [row] = await db.select().from(settings).where(eq(settings.key, key)).limit(1);
  return (secret = row.value);
}

/** The same person's mark for the same address however it is typed; null for what is not an address. */
export async function personOf(email: string | null | undefined): Promise<string | null> {
  const address = letterAddress(email);
  return address && createHmac("sha256", await letterSecret()).update(address).digest("hex").slice(0, 32);
}

export type Recipients = {
  list: { person: string; email: string }[];
  /** Different addresses on the orders, and how many of them have unsubscribed or cannot be written to. */
  found: number;
  left: number;
  broken: number;
};

/** Everyone the letter would go to now: each address once, the last to order first, without those who unsubscribed. */
export async function letterRecipients(audience: LetterAudience): Promise<Recipients> {
  const [rows, optouts] = await Promise.all([
    db
      .select({ email: orders.email })
      .from(orders)
      .where(and(ne(orders.email, ""), audience === "kept" ? and(notInArray(orders.status, ["cancelled", "merged"]), not(awaitingPaymentSql())) : undefined))
      .groupBy(orders.email)
      .orderBy(desc(max(orders.createdAt))),
    db.select({ person: letterOptouts.person }).from(letterOptouts),
  ]);
  const gone = new Set(optouts.map((o) => o.person));
  const seen = new Set<string>();
  const result: Recipients = { list: [], found: 0, left: 0, broken: 0 };
  for (const row of rows) {
    const email = letterAddress(row.email);
    if (!email) {
      result.broken++;
      continue;
    }
    if (seen.has(email)) continue;
    seen.add(email);
    result.found++;
    const person = (await personOf(email))!;
    if (gone.has(person)) result.left++;
    else result.list.push({ person, email });
  }
  return result;
}

// ── sending

/** Letters per call of the job, and how long one call may go on: well within the function's five minutes. */
const PORTION = 25;
const RUN_TIME = 3 * MINUTE;
/** Longer than a call can last, so a letter is let go only by a call that has really died. */
const LEASE = 6 * MINUTE;
/** After trouble with the mail server the next try waits this long. */
const PAUSE = 60 * MINUTE;
/** This many addresses refused one after another is the mail server's trouble, not theirs. */
const REFUSED_IN_A_ROW = 5;

export type LetterRun = {
  /** off, not the time, no mail server, too few products, nobody to write to, another call is at it, or sent something. */
  state: "off" | "quiet" | "no-mail" | "few-products" | "nobody" | "busy" | "done" | "ran";
  day?: string;
  sent: number;
  refused: number;
  left?: number;
  problem?: string | null;
};
type Post = ReturnType<typeof openBulkMail>;

/** Begins this Tuesday's letter: the row and everyone's place in it, all or nothing. */
async function beginLetter(day: string, set: LetterSettings, choice: LetterChoice): Promise<Letter | null> {
  const { list } = await letterRecipients(set.audience);
  if (!list.length) return null;
  // Whoever the last letter did not reach before the week ended goes first now.
  const [last] = await db.select({ id: letters.id }).from(letters).orderBy(desc(letters.day)).limit(1);
  const missed = new Set(
    last ? (await db.select({ person: letterSends.person }).from(letterSends).where(and(eq(letterSends.letterId, last.id), eq(letterSends.status, "skipped")))).map((s) => s.person) : [],
  );
  const inOrder = [...list.filter((r) => missed.has(r.person)), ...list.filter((r) => !missed.has(r.person))];
  return whenFree(() =>
    db.transaction(async (tx) => {
      const [letter] = await tx
        .insert(letters)
        .values({
          day,
          subject: letterContent(choice, { day, subject: set.subject }).subject,
          subjectByHand: Boolean(set.subject),
          promoIds: choice.promo.map((p) => p.id),
          freshIds: choice.fresh.map((p) => p.id),
        })
        .onConflictDoNothing()
        .returning();
      // Another call began it a moment ago.
      if (!letter) return null;
      for (let i = 0; i < inOrder.length; i += 200) {
        await tx.insert(letterSends).values(inOrder.slice(i, i + 200).map((r) => ({ letterId: letter.id, person: r.person, email: r.email, token: randomBytes(16).toString("base64url") })));
      }
      // What the admin chose was for this letter; the next one is chosen by itself again.
      await saveLetterSettings({ picks: NO_PICKS, subject: "" }, tx);
      return letter;
    }),
  );
}

/** Closes the letters of past weeks: whoever has not got theirs by now will get the new one instead. */
async function closeOld(day: string, now: Date) {
  const old = await db
    .select({ id: letters.id })
    .from(letters)
    .where(and(lt(letters.day, day), isNull(letters.finishedAt), or(isNull(letters.lockedUntil), lt(letters.lockedUntil, now))));
  for (const l of old) {
    await db.update(letterSends).set({ status: "skipped", email: null }).where(and(eq(letterSends.letterId, l.id), eq(letterSends.status, "waiting")));
    await db.update(letterSends).set({ email: null }).where(and(eq(letterSends.letterId, l.id), eq(letterSends.status, "sending")));
    await db.update(letters).set({ finishedAt: now, lockedUntil: null, problem: null }).where(eq(letters.id, l.id));
  }
}

const handedOver = async (since: Date) => (await db.select({ n: count() }).from(letterSends).where(gt(letterSends.sentAt, since)))[0].n;
const waitingIn = async (id: number) => (await db.select({ n: count() }).from(letterSends).where(and(eq(letterSends.letterId, id), eq(letterSends.status, "waiting"))))[0].n;

/**
 * One portion of this week's letter; begins it when its time has come. It can be called at any moment, twice at once or
 * after a call that died half-way: the letter of a day exists once, one call at a time holds it, and each address is
 * marked as being sent before the mail server hears of it. Nobody gets it twice; at worst one person misses one.
 */
export async function runLetter({ now = new Date(), post, portion = PORTION }: { now?: Date; post?: Post; portion?: number } = {}): Promise<LetterRun> {
  const run: LetterRun = { state: "off", sent: 0, refused: 0 };
  const started = Date.now();
  /** The time now, also when a check pretends that it is another day. */
  const clock = () => new Date(now.getTime() + (Date.now() - started));

  const day = currentLetterDay(now);
  await closeOld(day, now);
  const set = await getLetterSettings();
  if (!set.enabled) return run;
  if (!sendingHours(now)) return { ...run, state: "quiet" };
  if (!post && !mailConfigured()) return { ...run, state: "no-mail" };

  let [letter] = await db.select().from(letters).where(eq(letters.day, day)).limit(1);
  if (letter?.finishedAt) return { ...run, state: "done", day };
  if (!letter && !mayBegin(now, set.enabledAt)) return { ...run, state: "quiet" };

  // Chosen anew for every portion: the prices are today's, and what has sold out since gives way to something else.
  const picks: LetterPicks = letter ? { promo: letter.promoIds, fresh: letter.freshIds, not: [] } : set.picks;
  const choice = await chooseNow(picks);
  if (choice.promo.length + choice.fresh.length < LETTER_LEAST_PRODUCTS) return { ...run, state: "few-products", day };
  if (!letter) {
    const begun = await beginLetter(day, set, choice);
    if (!begun) return { ...run, state: "nobody", day };
    letter = begun;
  }

  // One call at a time holds the letter. The database decides, so two at the same moment cannot both have it.
  const [held] = await db
    .update(letters)
    .set({ lockedUntil: new Date(now.getTime() + LEASE) })
    .where(and(eq(letters.id, letter.id), isNull(letters.finishedAt), or(isNull(letters.lockedUntil), lt(letters.lockedUntil, now))))
    .returning();
  if (!held) return { ...run, state: "busy", day };
  run.state = "ran";
  run.day = day;

  let problem: string | null = null;
  const box = post ?? openBulkMail();
  try {
    // Left "sending" by a call that died: the letter may have gone, so it is not sent again.
    await db.update(letterSends).set({ email: null }).where(and(eq(letterSends.letterId, letter.id), eq(letterSends.status, "sending")));

    const content = letterContent(choice, { day, subject: letter.subjectByHand ? letter.subject : "" });
    await db
      .update(letters)
      .set({ subject: content.subject, promoIds: choice.promo.map((p) => p.id), freshIds: choice.fresh.map((p) => p.id) })
      .where(eq(letters.id, letter.id));

    const room = Math.min(portion, set.perDay - (await handedOver(new Date(now.getTime() - DAY))));
    const next =
      room > 0
        ? await db
            .select({ id: letterSends.id, person: letterSends.person, email: letterSends.email, token: letterSends.token })
            .from(letterSends)
            .where(and(eq(letterSends.letterId, letter.id), eq(letterSends.status, "waiting")))
            // Those that had trouble before go last, so that they do not hold the others back.
            .orderBy(asc(sql`${letterSends.error} is not null`), asc(letterSends.id))
            .limit(room)
        : [];
    if (next.length) {
      const ready = await box.ready();
      if (ready.state !== "sent") problem = ready.detail ?? "Пощенският сървър не отговаря.";
    }

    let refused: { id: number; email: string | null; detail: string }[] = [];
    for (const row of problem ? [] : next) {
      if (Date.now() - started > RUN_TIME) break;
      // Switched off in the meantime: the rest stay where they are.
      if (!(await getLetterSettings()).enabled) break;
      if (!row.email || (await isOut(row.person))) {
        await db.update(letterSends).set({ status: "skipped", email: null }).where(and(eq(letterSends.id, row.id), eq(letterSends.status, "waiting")));
        continue;
      }
      const mine = await db
        .update(letterSends)
        .set({ status: "sending", sentAt: clock() })
        .where(and(eq(letterSends.id, row.id), eq(letterSends.status, "waiting")))
        .returning({ id: letterSends.id });
      if (!mine.length) continue;

      const result = await box.send({ to: row.email, ...content.forToken(row.token) });
      const detail = (result.detail ?? "").replaceAll(row.email, "…");
      if (result.state === "sent") {
        await db.update(letterSends).set({ status: "sent", email: null, error: null }).where(eq(letterSends.id, row.id));
        run.sent++;
        refused = [];
      } else if (result.state === "refused") {
        await db.update(letterSends).set({ status: "failed", error: detail, sentAt: null }).where(eq(letterSends.id, row.id));
        run.refused++;
        refused.push({ id: row.id, email: row.email, detail });
        if (refused.length >= REFUSED_IN_A_ROW) {
          // So many in a row are no accident: they wait for another try with the rest.
          await db
            .update(letterSends)
            .set({ status: "waiting" })
            .where(inArray(letterSends.id, refused.map((r) => r.id)));
          run.refused -= refused.length;
          problem = detail;
          break;
        }
      } else if (result.state === "later") {
        await db.update(letterSends).set({ status: "waiting", error: detail, sentAt: null }).where(eq(letterSends.id, row.id));
        problem = detail;
        break;
      } else {
        // It may have gone: it stays "sending" for good.
        await db.update(letterSends).set({ email: null, error: detail }).where(eq(letterSends.id, row.id));
        problem = detail;
        break;
      }
    }
  } finally {
    box.close();
    run.left = await waitingIn(letter.id);
    run.problem = problem;
    await db
      .update(letters)
      .set({ lockedUntil: problem ? new Date(clock().getTime() + PAUSE) : null, problem, finishedAt: run.left === 0 ? clock() : null })
      .where(eq(letters.id, letter.id));
  }
  return run;
}

export type NextLetter = {
  /** The Tuesday it goes out, or would go out if it were switched on now. */
  day: string;
  settings: LetterSettings;
  choice: LetterChoice;
  /** Null when there are too few products for a letter. */
  content: LetterContent | null;
};

/** The next letter as it stands now, for the admin to look at. */
export async function nextLetter(now = new Date()): Promise<NextLetter> {
  const [set, [last]] = await Promise.all([getLetterSettings(), db.select({ day: letters.day }).from(letters).orderBy(desc(letters.day)).limit(1)]);
  const day = nextLetterDay(now, set.enabled ? set.enabledAt : now.getTime(), last?.day ?? null);
  const choice = await chooseNow(set.picks);
  const enough = choice.promo.length + choice.fresh.length >= LETTER_LEAST_PRODUCTS;
  return { day, settings: set, choice, content: enough ? letterContent(choice, { day, subject: set.subject }) : null };
}

/** Once a day: forgets what is no longer needed. */
export async function pruneLetters(now = new Date()) {
  const before = (days: number) => sql`${letterSends.letterId} in (select l.id from letters l where l.created_at < ${Math.floor((now.getTime() - days * DAY) / 1000)})`;
  // The refused addresses, kept for the admin to see; the privacy page says 30 days.
  await db.update(letterSends).set({ email: null }).where(and(isNotNull(letterSends.email), eq(letterSends.status, "failed"), before(30)));
  // After a year the counts stay and whose they were does not. Links in so old a letter stop working.
  await db
    .update(letterSends)
    .set({ person: sql`'old-' || ${letterSends.id}`, token: sql`'old-' || ${letterSends.id}` })
    .where(and(not(sql`${letterSends.person} like 'old-%'`), before(365)));
}

// ── unsubscribing

const isOut = async (person: string) => (await db.select({ p: letterOptouts.person }).from(letterOptouts).where(eq(letterOptouts.person, person)).limit(1)).length > 0;

const isToken = (token: string) => /^[A-Za-z0-9_-]{22}$/.test(token);
async function sendOf(token: string) {
  if (!isToken(token)) return null;
  const [row] = await db.select().from(letterSends).where(eq(letterSends.token, token)).limit(1);
  return row ?? null;
}

/** Writes down that a person wants no letters, for good, and takes them out of the one on its way. */
export async function optOut(person: string, source: "letter" | "checkout" | "admin", tx: Tx | typeof db = db) {
  await tx.insert(letterOptouts).values({ person, source }).onConflictDoNothing();
  await tx.update(letterSends).set({ status: "skipped", email: null }).where(and(eq(letterSends.person, person), eq(letterSends.status, "waiting")));
}

/** From the link in a letter. False when the link is not one of ours or is over a year old. */
export async function unsubscribe(token: string, now = new Date()): Promise<boolean> {
  const row = await sendOf(token);
  if (!row) return false;
  await optOut(row.person, "letter");
  await db.update(letterSends).set({ leftAt: now }).where(and(eq(letterSends.id, row.id), isNull(letterSends.leftAt)));
  return true;
}

/** Changed their mind on the same page: only the person with the letter can do it, never the shop. */
export async function resubscribe(token: string): Promise<boolean> {
  const row = await sendOf(token);
  if (!row) return false;
  await db.delete(letterOptouts).where(eq(letterOptouts.person, row.person));
  await db.update(letterSends).set({ leftAt: null }).where(eq(letterSends.person, row.person));
  return true;
}

/** Whether the letter's reader is unsubscribed now; null for a link that is not ours. */
export async function subscriptionOf(token: string): Promise<"in" | "out" | null> {
  const row = await sendOf(token);
  return row && ((await isOut(row.person)) ? "out" : "in");
}

/** By address, for somebody who asked the shop. False when it is not an address. */
export async function unsubscribeAddress(email: string): Promise<boolean> {
  const person = await personOf(email);
  if (!person) return false;
  await optOut(person, "admin");
  return true;
}

// ── what it brought

/** Somebody opened a link in the letter. */
export async function recordLetterClick(token: string, now = new Date()) {
  if (!isToken(token)) return;
  await db
    .update(letterSends)
    .set({ clickedAt: now, clicks: sql`${letterSends.clicks} + 1` })
    .where(eq(letterSends.token, token));
}

/** The letter an order came from: the last one in which this address opened a link in the days before. */
export async function letterBehind(email: string, now = new Date()): Promise<number | null> {
  const person = await personOf(email);
  if (!person) return null;
  const [row] = await db
    .select({ letterId: letterSends.letterId })
    .from(letterSends)
    .where(and(eq(letterSends.person, person), gte(letterSends.clickedAt, new Date(now.getTime() - LETTER_ORDER_DAYS * DAY))))
    .orderBy(desc(letterSends.clickedAt))
    .limit(1);
  return row?.letterId ?? null;
}

export type LetterStats = {
  id: number;
  day: string;
  subject: string;
  finished: boolean;
  problem: string | null;
  /** When the next try is, while a problem holds the letter back. */
  retryAt: Date | null;
  sent: number;
  waiting: number;
  failed: number;
  unsure: number;
  skipped: number;
  /** People who opened a link, how many times in all, and who unsubscribed from it. */
  clicked: number;
  clicks: number;
  left: number;
  orders: number;
  /** The goods in those orders, without the delivery. */
  revenue: number;
};

/** The addresses the mail server refused in the last letters, for the admin to see a mistake in them. */
export async function refusedAddresses(): Promise<{ email: string; error: string | null }[]> {
  const rows = await db
    .select({ email: letterSends.email, error: letterSends.error })
    .from(letterSends)
    .where(and(eq(letterSends.status, "failed"), isNotNull(letterSends.email)))
    .orderBy(desc(letterSends.id))
    .limit(50);
  return rows.map((r) => ({ email: r.email!, error: r.error }));
}

/** Every letter so far, the last one first. */
export async function letterStats(): Promise<LetterStats[]> {
  const n = (condition: ReturnType<typeof sql>) => sql<number>`coalesce(sum(case when ${condition} then 1 else 0 end), 0)`;
  const status = (s: string) => n(sql`${letterSends.status} = ${s}`);
  const [rows, sends, brought] = await Promise.all([
    db.select().from(letters).orderBy(desc(letters.day)),
    db
      .select({
        letterId: letterSends.letterId,
        sent: status("sent"),
        waiting: status("waiting"),
        failed: status("failed"),
        unsure: status("sending"),
        skipped: status("skipped"),
        clicked: n(sql`${letterSends.clicks} > 0`),
        clicks: sql<number>`coalesce(sum(${letterSends.clicks}), 0)`,
        left: n(sql`${letterSends.leftAt} is not null`),
      })
      .from(letterSends)
      .groupBy(letterSends.letterId),
    // An order put into another one keeps its letter, and its goods are found among the other's. Neither the cancelled
    // nor the card orders nobody has paid are counted, as everywhere in the statistics.
    db.all<{ letter_id: number; orders: number; revenue: number }>(sql`
      select o.letter_id, count(distinct o.id) as orders, coalesce(sum(i.price * i.qty), 0) as revenue
      from orders o
      join order_items i on coalesce(i.merged_from_id, i.order_id) = o.id
      join (select ${orders.id} as id from ${orders} where ${notInArray(orders.status, ["cancelled", "merged"])} and not ${awaitingPaymentSql()}) home on home.id = i.order_id
      where o.letter_id is not null
      group by o.letter_id`),
  ]);
  const byLetter = new Map(sends.map((s) => [s.letterId, s]));
  const byOrders = new Map(brought.map((b) => [Number(b.letter_id), b]));
  const none = { sent: 0, waiting: 0, failed: 0, unsure: 0, skipped: 0, clicked: 0, clicks: 0, left: 0 };
  return rows.map((l) => {
    const s = byLetter.get(l.id) ?? none;
    const b = byOrders.get(l.id);
    return {
      id: l.id,
      day: l.day,
      subject: l.subject,
      finished: l.finishedAt !== null,
      problem: l.problem,
      retryAt: l.problem ? l.lockedUntil : null,
      sent: s.sent,
      waiting: s.waiting,
      failed: s.failed,
      unsure: s.unsure,
      skipped: s.skipped,
      clicked: s.clicked,
      clicks: s.clicks,
      left: s.left,
      orders: Number(b?.orders ?? 0),
      revenue: Number(b?.revenue ?? 0),
    };
  });
}
