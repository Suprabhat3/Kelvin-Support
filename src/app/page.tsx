import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/server/db";
import { readInbox } from "@/server/db/inbox";
import { Workspace } from "@/components/inbox/workspace";

async function Inbox() {
  await connection();
  let rows;
  try {
    rows = await readInbox(await getDb());
  } catch {
    return <Notice error />;
  }
  return rows.length ? <Workspace inbox={rows} /> : <Notice />;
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
