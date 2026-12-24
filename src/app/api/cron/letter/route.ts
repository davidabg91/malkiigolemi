import { runLetter } from "@/lib/letters";

export const maxDuration = 300;

/**
 * Every ten minutes during the day (vercel.json): sends the next portion of the weekly letter, or does nothing when it is
 * switched off, not Tuesday yet, or everyone has theirs (lib/letters.ts). Vercel sends CRON_SECRET as a bearer token.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  try {
    const run = await runLetter();
    if (run.problem) console.error("Weekly letter:", run.problem);
    return Response.json(run);
  } catch (e) {
    console.error("Weekly letter failed:", e);
    return Response.json({ error: "failed" }, { status: 500 });
  }
}
