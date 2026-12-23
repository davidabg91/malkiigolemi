import { getSession } from "@/lib/auth";
import { awaitingMailOf } from "@/lib/order-mail";

/** The e-mail asking the customer of an unpaid order to finish it, as they see it, for a signed-in admin. */
export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  if ((await getSession())?.role !== "admin") return new Response(null, { status: 404 });
  const id = Number((await ctx.params).id);
  const mail = Number.isInteger(id) ? await awaitingMailOf(id) : undefined;
  if (!mail) return new Response(null, { status: 404 });
  return new Response(mail.html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" } });
}
