import { getSession } from "@/lib/auth";
import { TRIAL_TOKEN } from "@/lib/letter-mail";
import { nextLetter } from "@/lib/letters";

/** The next weekly letter as its readers will see it, for a signed-in admin. */
export async function GET() {
  if ((await getSession())?.role !== "admin") return new Response(null, { status: 404 });
  const { content } = await nextLetter();
  if (!content) return new Response(null, { status: 404 });
  return new Response(content.forToken(TRIAL_TOKEN).html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" } });
}
