import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/server/db";
import { reviewCookie } from "@/server/db/inbox";
import { mutate, requestSchema, ReviewError, startSession } from "@/server/db/reviews";

const hosted = process.env.VERCEL === "1" || ["preview", "production"].includes(process.env.VERCEL_ENV ?? "");
const headers = { "Cache-Control": "private, no-store" };
const bursts = new Map<string, { until: number; count: number }>();

// Per-instance burst protection. Use an edge limit as well before public release.
function throttle(request: NextRequest) {
  const key = hosted ? request.headers.get("x-vercel-forwarded-for") ?? "unknown" : "local";
  const now = Date.now();
  if (bursts.size >= 2048) {
    for (const [ip, entry] of bursts) if (entry.until <= now) bursts.delete(ip);
  }
  const entry = bursts.get(key);
  if (entry && entry.until > now) {
    if (++entry.count <= 120) return;
  } else if (bursts.size < 2048) {
    bursts.set(key, { count: 1, until: now + 60000 });
    return;
  }
  throw new ReviewError(429, "Too many requests. Try again in a minute.");
}

async function parseRequest(request: NextRequest) {
  const protocol = hosted ? "https:" : request.nextUrl.protocol;
  if (request.headers.get("origin") !== protocol + "//" + request.headers.get("host")) {
    throw new ReviewError(403, "Open the inbox on this site to save reviews.");
  }
  throttle(request);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    throw new ReviewError(415, "Expected JSON.");
  }
  const reader = request.body?.getReader();
  const decoder = new TextDecoder();
  let body = "";
  let size = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 4096) {
      await reader.cancel();
      throw new ReviewError(413, "Review request too large.");
    }
    body += decoder.decode(value, { stream: true });
  }
  let input: unknown;
  try { input = JSON.parse(body + decoder.decode()); } catch { input = null; }
  const result = requestSchema.safeParse(input);
  if (!result.success) throw new ReviewError(400, "Use a listed action, correction reason, approved wording or valid preview limits.");
  return result.data;
}

export async function POST(request: NextRequest) {
  try {
    const input = await parseRequest(request);
    const token = request.cookies.get(reviewCookie)?.value;
    const db = await getDb();
    if (input.action === "start") {
      const hours = process.env.DEMO_TTL_HOURS ? Number(process.env.DEMO_TTL_HOURS) : hosted ? 24 : null;
      if (hours !== null && (!Number.isInteger(hours) || hours < 1 || hours > 8760)) {
        throw new ReviewError(503, "Demo expiry is not configured correctly.");
      }
      const { session, secret } = await startSession(db, token, hours);
      const response = NextResponse.json({ session }, { headers });
      if (secret) response.cookies.set(reviewCookie, secret, {
        httpOnly: true, sameSite: "lax", secure: hosted || request.nextUrl.protocol === "https:",
        path: "/", maxAge: (hours ?? 8760) * 3600,
      });
      return response;
    }
    const result = await mutate(db, token, input);
    const response = NextResponse.json(result, { headers });
    if (input.action === "reset") response.cookies.delete(reviewCookie);
    return response;
  } catch (error) {
    const failure = error instanceof ReviewError ? error :
      new ReviewError(503, "Could not confirm the save. Retry or reload to check your history.");
    return NextResponse.json({ error: failure.message }, { status: failure.status, headers });
  }
}
