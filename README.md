# Kelvin Support

Kelvin's review workspace uses Next.js App Router, TypeScript, Tailwind CSS, Drizzle ORM and libSQL. The [local setup](#local-setup) uses SQLite. The supplied sample inbox and implementation guide live outside this Git repository in `../data/` and `../docs/`.

## Review workspace

Open [the inbox](http://127.0.0.1:3000) after seeding. The most urgent message appears first, then the oldest within each priority. All times use India Standard Time. Use the sidebar to choose a queue or team, then narrow the results by priority, route or search. Changing the sidebar view clears search and filters.

- Start with **m11**. Record the Safety handoff, then mark the local task reviewed. Use **Flag correction** to note a concern without removing the specialist. The demo never contacts the team.
- Press `/` and search for **m17**. Compare the visit slot and export age with the proposed reply. Try **Edit**, select a greeting or closing, choose a reason and approve the edit. Reload, search again and expand **Original draft** and **Audit history**. You can also approve the original, reject a pending draft or reroute for manual review.
- Search for **SR-40112**. Select any of the three related messages to follow the dispatch escalation. Matching references do not verify sender identity.

Use the up and down arrows to change selection. On small screens, open a message to read it and return with the back arrow. The filter menu includes **Review state**. Queue and route counts describe the original recommendations. Team filters follow the current assignment.

### Reviews and corrections

Approval records a local judgement about wording. **No emails are sent and no service tickets are updated.** Factual clauses stay locked. Reject a wrong fact or reroute for investigation. An operational check or unverified duplicate contact keeps approval blocked even after a local task is reviewed. Rerouting supersedes any approval and creates a pending manual task. Protected assignments allow a correction flag instead of reassignment.

The first save starts a private demo in the current browser. Use a private window for a second visitor. **Reset my demo** clears this browser session’s reviews, tasks and audit history across tabs. The baseline stays intact. Local workspaces have no server expiry by default. The browser cookie lasts up to a year. Hosted sessions default to 24 hours. Set `DEMO_TTL_HOURS` to an integer from 1 to 8760 to override expiry.

- The [POST handler](src/app/api/review/route.ts) checks the origin, body size and allowed fields. A random HttpOnly cookie identifies the visitor. The database retains only a hash of its secret.
- The [review service](src/server/db/reviews.ts) reloads the selected decision, checks ticket evidence and validates [allowed actions](src/core/review.ts). An operation ID deduplicates retries. Stale edits require a reload. A changed evidence fingerprint invalidates an earlier approval.
- One transaction updates the task or appends a review and records the audit event. The timeline shows revision, time, team changes, reason and policy version. Edited text is stored separately from the original. The demo identifies reviewers by session only. Real operations need staff authentication, access controls and a retention policy.

The [server query](src/server/db/inbox.ts) reads the masked sample for the current policy and analysis versions. Its fingerprint pins the reviewed fictional export so a new import cannot silently replace the demo. The browser filters this bounded queue locally. A larger authenticated inbox will need server-side filtering, pagination and a separate detail query.

## Offline decision engine

Run `pnpm evaluate` from this directory after installing the locked dependencies. It reads `../data/client-inbox.json` without a database, provider key or network connection. Open `out/review.csv` locally for the queue and `out/triage.json` for masked evidence, contact history, reasons and delivery blockers.

Both reports stay out of Git. Masking removes some identifiers, but ticket references, visit details, drafts and message excerpts can still identify a case. Share aggregate counts or reviewed synthetic examples. Keep inbox files, local databases, review history, logs and credentials private.

| Result | Sample |
|---|---|
| Routine drafts | 8 |
| Operational actions | 4 |
| Human escalations | 5 |
| Team referrals | 4 |
| Clarification, internal lookup, suppression | 1 each |
| Future appointment candidates | 7 messages across 6 tickets |
| Eligible for automatic delivery / sent | 0 / 0 |

Fourteen messages have proposed text. Eight are ready for routine review, five require an operational check and one asks for a complete reference. All drafts need review. The supplied export cannot establish current assignments, sender identity, ownership or thread history. There is no sending integration.

1. [Local analysis](src/core/analyse.ts) scans the masked subject and body for multiple intents and risk signals. [Policy](src/core/decide.ts) assigns the highest-priority route while retaining secondary tasks. See the original three related contacts in m01, m07 and m15.
2. [Templates](src/core/draft.ts) use only controlled text and structured fields. [Shadow checks](src/core/shadow.ts) assess future scheduled visits separately from draft availability. A two-hour maximum record age is a proposed pilot threshold.
3. [Replay](src/core/replay.ts) runs the same chronological evaluation for exports and storage. Increment the policy or analysis version when changing behaviour. The template version is part of the analysis version.

Run `pnpm test` with `../docs/fixtures/expected-decisions.csv` present. Only the [fixture tests](tests/decisions.test.ts) read that file. The [challenge tests](tests/policy.test.ts) use fresh references and conflicting requests. Matching the sample does not establish performance on new mail. A next evaluation should use unseen messages, especially mixed intents, negation and less common Hinglish phrasing.

## Local setup

Run these commands inside the app directory with Node.js 22.18 and pnpm 12.26.

```sh
pnpm install --frozen-lockfile
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Open [localhost:3000](http://localhost:3000). No credentials are required. The [home page](src/app/page.tsx) loads the [workspace](src/components/inbox/workspace.tsx) at request time.

## Database

`pnpm db:migrate` creates `data/kelvin.db`, applies pending [migrations](drizzle/) and checks foreign key integrity. The directory is created automatically. The initial migration creates eight empty application tables.

Use `await getDb()` from `@/server/db` in Node.js server code. The connection opens on first use. Page requests and builds never apply migrations. Local and hosted databases have independent data.

### Import the sample

`pnpm db:seed` validates the sample before opening the database. A fresh run inserts 24 messages, 13 tickets, 24 decisions and 14 original drafts. A second run adds zero rows. Existing messages and tickets can be enriched by rerunning the seed after upgrading.

- [Ingestion](src/core/ingest.ts) validates timestamps, IDs, dates and slot bounds. It masks phone numbers, Aadhaar numbers and email addresses in subjects and bodies. Only the selected fields enter storage. Pattern matching has limited coverage, so keep real customer mail out of this demo.
- [Ticket context](src/core/context.ts) resolves exact references from the masked snapshot in memory. It separates orders, malformed references, ambiguous requests and missing tickets. It counts related contacts in receipt order and checks visit windows in Asia/Kolkata. The [tests](tests/ingest.test.ts) exercise this step independently of the database.
- [Storage](src/server/db/seed.ts) writes all four baseline tables in a single transaction. A SHA-256 fingerprint of the parsed JSON identifies each snapshot. Whitespace outside strings is ignored. Changes to fields or ordering create a separate snapshot. Existing records and review history stay intact.

### Schema changes

1. Update [schema.ts](src/server/db/schema.ts) and run `pnpm db:generate --name=describe_change`.
2. Review the generated SQL, especially table rebuilds, constraints and existing data. Keep the SQL and Drizzle metadata together in version control. Leave previously applied migrations intact.
3. Run `pnpm db:migrate` and `pnpm test`. Test upgrades on a populated copy before migrating persistent data.

### Turso and Vercel

Select this directory as the Vercel project root. Configure `DATABASE_URL` (a `libsql://` URL) and `DATABASE_AUTH_TOKEN` as server variables for each environment. Use different Turso databases for preview and production. See [.env.example](.env.example) for the format. Keep secrets out of Git and shell arguments.

Run migrations once per release from this directory in a trusted environment with the target credentials. The runner loads Next.js environment files, including `.env.local`. Verify the target and take a snapshot before changing persistent data. Pass just the hostname for Turso, replacing the example below.

```sh
pnpm db:migrate your-database.turso.io
pnpm db:seed your-database.turso.io
```

Both commands refuse a missing or mismatched remote hostname. Run the seed only from a trusted checkout with the invented sample. Vercel requires both Turso variables when a connection opens. Verify preview before production. Hosted access has yet to be tested.

## Checks

Run `pnpm test`, `pnpm lint`, `pnpm typecheck` and `pnpm build` inside this directory. The database tests apply the real migration to isolated in-memory SQLite databases and require no credentials. Use `pnpm start` to serve a production build.

The [review tests](tests/reviews.test.ts) cover approval guards, stale evidence, session isolation, retry and rollback. To run the [inbox](e2e/inbox.pw.ts) and [review](e2e/reviews.pw.ts) browser checks, keep the seeded app running on port 3000. Run `pnpm exec playwright install chromium` once, then `pnpm exec playwright test`. To use an existing Chrome installation instead, set `CHROME_CHANNEL=chrome` in the test environment. Playwright writes failure details to the ignored `out/playwright/` directory.
