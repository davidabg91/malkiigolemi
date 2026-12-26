import { z } from "zod";
import { getSession } from "@/lib/auth";
import { noteCall } from "@/lib/order-events";

const body = z.object({ id: z.number().int().positive() });

/**
 * An admin pressed a customer's number (components/admin/CallButton.tsx). A route and not a server action, because the
 * phone's dial screen opens over the page in the same moment and only a `keepalive` request surely outlives that.
 */
export async function POST(request: Request) {
  if ((await getSession())?.role !== "admin") return new Response(null, { status: 404 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  const called = parsed.success ? await noteCall(parsed.data.id) : null;
  if (!called) return new Response(null, { status: 400 });
  return Response.json(called, { headers: { "Cache-Control": "private, no-store" } });
}
