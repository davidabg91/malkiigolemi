import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { site } from "./site";

/**
 * Mail goes out over SMTP: SMTP_USER + SMTP_PASS, with SMTP_HOST/SMTP_PORT for the provider (Gmail when
 * unset; Brevo's free relay is smtp-relay.brevo.com:587). MAIL_FROM is the sender shown to customers, e.g. an
 * address on the shop's domain. Replies go to the shop's mailbox (site.email), since the domain itself has
 * no inbox. RESEND_API_KEY still works instead of SMTP.
 */
const smtp = () => {
  const user = process.env.SMTP_USER?.trim();
  const host = process.env.SMTP_HOST || "smtp.gmail.com";
  // Google shows app passwords as "abcd efgh ijkl mnop"; pasted with the spaces, quotes or a stray line break they are rejected.
  const raw = process.env.SMTP_PASS?.trim().replace(/^["'](.*)["']$/, "$1");
  const pass = host === "smtp.gmail.com" ? raw?.replace(/\s+/g, "") : raw;
  return user && pass ? { host, port: Number(process.env.SMTP_PORT || 465), user, pass } : null;
};

let transporter: Transporter | undefined;

async function viaSmtp(from: string, to: string, subject: string, html: string, replyTo: string) {
  const cfg = smtp()!;
  transporter ??= nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.port === 465,
    auth: { user: cfg.user, pass: cfg.pass },
  });
  await transporter.sendMail({ from, to, subject, html, replyTo });
  return true;
}

async function viaResend(key: string, from: string, to: string, subject: string, html: string, replyTo: string) {
  const send = () =>
    fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, subject, html, reply_to: replyTo }),
    });
  let res = await send();
  // Resend allows a few requests a second; marking many orders shipped at once can hit that.
  if (res.status === 429) {
    await new Promise((r) => setTimeout(r, 1200));
    res = await send();
  }
  if (!res.ok) console.error("sendMail failed", res.status, await res.text().catch(() => ""));
  return res.ok;
}

/**
 * Sends one e-mail. Returns false when e-mail is not configured or the send fails, so callers can
 * keep the message for later; never throws. `replyTo` defaults to the shop's mailbox.
 */
export async function sendMail(to: string, subject: string, html: string, replyTo: string = site.email): Promise<boolean> {
  const from = process.env.MAIL_FROM || process.env.SMTP_USER;
  const key = process.env.RESEND_API_KEY;
  if (!from || (!smtp() && !key)) return false;
  try {
    return smtp() ? await viaSmtp(from, to, subject, html, replyTo) : await viaResend(key!, from, to, subject, html, replyTo);
  } catch (e) {
    console.error("sendMail failed", e);
    return false;
  }
}

/** A letter to one of many readers: with the text for programs that show no HTML, and headers of its own. */
export type BulkMail = { to: string; subject: string; html: string; text: string; headers: Record<string, string> };
/**
 * sent: the mail server took it. refused: it will not take this address. later: it took nothing now (a limit, a login, no
 * connection), so the same letter can be tried again. unsure: the line broke while the letter was on its way, so it may
 * have been taken, and trying again could bring it twice.
 */
export type BulkResult = { state: "sent" | "refused" | "later" | "unsure"; detail?: string };

/** What a failed send means; nodemailer sets `responseCode` only when the server itself answered. */
export function readMailError(e: unknown): BulkResult {
  const err = (e ?? {}) as { message?: string; response?: string; responseCode?: number; code?: string; command?: string; syscall?: string };
  const detail = (err.response || err.message || String(e)).split("\n")[0].slice(0, 300);
  if (err.command === "RCPT TO" && err.responseCode && err.responseCode >= 500) return { state: "refused", detail };
  // The address itself cannot be written on an envelope.
  if (err.command === "API" && err.code === "EENVELOPE") return { state: "refused", detail };
  const neverLeft = err.responseCode || err.syscall === "connect" || ["EAUTH", "EDNS", "ETLS", "EENVELOPE", "EMESSAGE"].includes(err.code ?? "") || /^(Connection timeout|Greeting never received)/.test(err.message ?? "");
  return { state: neverLeft ? "later" : "unsure", detail };
}

/**
 * Opens the mail server for a portion of letters. `ready` logs in without sending, so that a wrong password or a server
 * that does not answer is known before the first address is touched. Nothing here throws.
 */
export function openBulkMail(): { ready: () => Promise<BulkResult>; send: (mail: BulkMail) => Promise<BulkResult>; close: () => void } {
  const from = mailSender();
  const cfg = smtp();
  const key = process.env.RESEND_API_KEY;
  if (!cfg) {
    return {
      ready: async () => (from && key ? { state: "sent" } : { state: "later", detail: "Пощата на сайта не е настроена." }),
      send: async ({ to, subject, html, text, headers }) => {
        try {
          const res = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
            body: JSON.stringify({ from, to, subject, html, text, headers, reply_to: site.email }),
            signal: AbortSignal.timeout(20_000),
          });
          if (res.ok) return { state: "sent" };
          const detail = `${res.status} ${(await res.text().catch(() => "")).slice(0, 200)}`;
          return { state: res.status === 422 ? "refused" : "later", detail };
        } catch (e) {
          return { state: "unsure", detail: e instanceof Error ? e.message : String(e) };
        }
      },
      close: () => {},
    };
  }
  const post = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.port === 465,
    auth: { user: cfg.user, pass: cfg.pass },
    // Short, because a server that hangs would otherwise hold the whole portion.
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });
  return {
    ready: () =>
      post.verify().then(
        () => ({ state: "sent" as const }),
        (e) => ({ state: "later" as const, detail: readMailError(e).detail }),
      ),
    send: (mail) =>
      post.sendMail({ from, replyTo: site.email, ...mail }).then(
        () => ({ state: "sent" as const }),
        (e) => readMailError(e),
      ),
    close: () => post.close(),
  };
}

/** The sender customers see, e.g. "Поръчки за малки и големи <porachki@malkiigolemi.com>". */
export const mailSender = () => process.env.MAIL_FROM || process.env.SMTP_USER || "";

export const mailConfigured = () => Boolean(smtp() || (process.env.RESEND_API_KEY && process.env.MAIL_FROM));

/**
 * For the admin's test button: logs in to the SMTP server without sending, and describes the settings
 * without revealing the password (only its length and whether it looks like a Gmail app password).
 */
export async function checkSmtp(): Promise<{ ok: boolean; detail: string }> {
  const cfg = smtp();
  if (!cfg) return { ok: false, detail: "Липсва SMTP_USER или SMTP_PASS." };
  const shape =
    cfg.host === "smtp.gmail.com"
      ? /^[a-z]{16}$/.test(cfg.pass)
        ? ", прилича на парола за приложение"
        : ", НЕ прилича на парола за приложение (трябват 16 малки латински букви)"
      : "";
  const settings = `Акаунт: ${cfg.user} · сървър: ${cfg.host}:${cfg.port} · парола: ${cfg.pass.length} знака${shape}.`;
  try {
    await nodemailer.createTransport({ host: cfg.host, port: cfg.port, secure: cfg.port === 465, auth: { user: cfg.user, pass: cfg.pass } }).verify();
    return { ok: true, detail: settings };
  } catch (e) {
    const message = e instanceof Error ? e.message.split("\n")[0].replace(/https?:\/\/\S+/g, "").trim() : "";
    const reason = message || (e as { code?: string }).code || String(e);
    return { ok: false, detail: `${settings} Отговор на сървъра: ${reason}` };
  }
}
