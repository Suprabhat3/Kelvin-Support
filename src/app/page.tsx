import { Suspense } from "react";
import { connection } from "next/server";
import { cookies } from "next/headers";
import { loadReviews } from "@/server/db/reviews";
import { getDb } from "@/server/db";
import { readInbox } from "@/server/db/inbox";
import { Workspace } from "@/components/inbox/workspace";

async function Inbox() {
  await connection();
  let rows;
  let reviews;
  try {
    const db = await getDb();
    const token = (await cookies()).get("kelvin-review")?.value;
    [rows, reviews] = await Promise.all([readInbox(db), loadReviews(db, token)]);
  } catch {
    return <Notice error />;
  }
  return rows.length ? <Workspace inbox={rows} initial={reviews} /> : <Notice />;
}

function Notice({ error = false }) {
  return (
    <main className="mx-auto max-w-md px-6 py-24 text-center">
      <h1 className="text-xl font-semibold">{error ? "Inbox unavailable" : "No sample decisions yet"}</h1>
      <p className="my-4 text-muted">{error ? "Check the database connection and migrations, then reload the inbox."
        : "Run pnpm db:seed with the original sample to load the inbox."}</p>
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
