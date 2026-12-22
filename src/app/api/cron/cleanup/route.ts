import { timingSafeEqual } from "node:crypto";
import { getDb } from "../../../../server/db";
import { cleanupExpired } from "../../../../server/db/reviews";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const auth = Buffer.from(request.headers.get("authorization") ?? "");
  const secret = process.env.CRON_SECRET;
  const expected = Buffer.from("Bearer " + secret);
  if (process.env.VERCEL_ENV !== "production" || !secret || secret.trim().length < 32 ||
      auth.length !== expected.length || !timingSafeEqual(auth, expected)) {
    return new Response(null, { status: 401, headers });
  }
  try {
    const removed = await cleanupExpired(await getDb());
    return Response.json({ removed }, { headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
