import { Suspense } from "react";
import { connection } from "next/server";
import { cookies } from "next/headers";
import { loadReviews } from "@/server/db/reviews";
import { getDb } from "@/server/db";
import { readInbox, reviewCookie, sample } from "@/server/db/inbox";
import { Workspace } from "@/components/inbox/workspace";

async function Inbox() {
  await connection();
  if (process.env.VERCEL_ENV === "production" && !process.env.DATABASE_URL && !process.env.DATABASE_AUTH_TOKEN) {
    return <main className="mx-auto max-w-md px-6 py-24 text-center">
      <h1 className="text-xl font-semibold">Kelvin Support</h1>
      <p className="mt-3 text-muted">Demo setup in progress. The inbox is unavailable.</p>
    </main>;
  }
  let rows;
  let reviews;
  try {
    const db = await getDb();
    const token = (await cookies()).get(reviewCookie)?.value;
    [rows, reviews] = await Promise.all([readInbox(db), loadReviews(db, token)]);
  } catch {
    return <Notice error />;
  }
  if (!rows.length) return <Notice />;
  const insights = process.env.NODE_ENV === "development"
    ? await (await import("@/server/ai/insights")).readInsights(sample) : {};
  return <Workspace inbox={rows} initial={reviews} insights={insights} />;
}

function Notice({ error = false }) {
  return (
    <main className="mx-auto max-w-md px-6 py-24 text-center">
      <h1 className="text-xl font-semibold">{error ? "Inbox unavailable" : "No sample decisions yet"}</h1>
      <p className="my-4 text-muted">{error ? "Check the database connection and migrations, then reload the inbox."
        : "Run pnpm db:seed to load the demo, then reload the inbox."}</p>
      <form action="/" method="get"><button className="text-accent underline">Reload inbox</button></form>
    </main>
  );
}

export default function Home() {
  return (
    <Suspense fallback={<p role="status" className="p-10 text-muted">Loading inbox…</p>}>
      <Inbox />
    </Suspense>
  );
}
