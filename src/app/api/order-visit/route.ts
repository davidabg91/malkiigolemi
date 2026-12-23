import { z } from "zod";
import { visitorOf } from "@/lib/analytics";
import { getSession } from "@/lib/auth";
import { noteOrderVisit } from "@/lib/order-events";

const visit = z.object({ number: z.string().min(1).max(40), from: z.enum(["imeil", "stripe", "drugo"]) });

/** The customer opened the page of an unpaid order (components/OrderVisit.tsx). Always answers 204. */
export async function POST(request: Request) {
  const done = new Response(null, { status: 204 });
  // Programs that check the links in e-mails are not the customer.
  if (!visitorOf(request.headers)) return done;
  const text = await request.text().catch(() => "");
  if (!text || text.length > 200) return done;
  // Neither is the shop looking at the customer's page.
  if ((await getSession())?.role === "admin") return done;
  try {
    const { number, from } = visit.parse(JSON.parse(text));
    await noteOrderVisit(number, from);
  } catch {
    // Malformed or a database hiccup: never worth an error to the customer.
  }
  return done;
}
