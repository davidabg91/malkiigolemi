import { TRIAL_TOKEN } from "@/lib/letter-mail";
import { unsubscribe } from "@/lib/letters";

type Props = { params: Promise<{ token: string }> };

/**
 * The address in the letter's List-Unsubscribe header: the mail program's own „Отписване“ button posts here (RFC 8058),
 * with no cookie, no sign-in and nothing more to press. The page for people is app/(shop)/otpisvane.
 */
export async function POST(_request: Request, { params }: Props) {
  const { token } = await params;
  const known = token === TRIAL_TOKEN || (await unsubscribe(token));
  return new Response(known ? "Готово. Повече няма да получаваш седмичното писмо." : "Тази връзка вече не важи.", {
    status: known ? 200 : 404,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

/** Opened as a page, for example by a program that checks links: it unsubscribes nobody and shows the page instead. */
export async function GET(_request: Request, { params }: Props) {
  const { token } = await params;
  return new Response(null, { status: 303, headers: { Location: `/otpisvane/${encodeURIComponent(token)}`, "Cache-Control": "no-store" } });
}
