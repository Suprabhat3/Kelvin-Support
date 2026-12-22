# Kelvin Support

Review a day of appliance support mail, check each recommendation against ticket evidence and record corrections. Built with Next.js, TypeScript, Tailwind CSS, Drizzle ORM and libSQL. **Sending is disabled.**

## Run the demo

From the repository root with Node.js 22.18 and pnpm 12.26 installed, run

```sh
pnpm demo
```

Open the local URL printed by Next.js, usually [127.0.0.1:3000](http://127.0.0.1:3000). The [bootstrap](scripts/demo.mjs) installs missing dependencies from the frozen lockfile, migrates and seeds SQLite, writes both reports and starts a loopback server. The first install needs registry access or a populated pnpm cache. No credentials, sibling folders, hosted database or model calls are required. Stop the server with Ctrl+C. Rerunning preserves reviews.

The public [fixture](fixtures/demo.ts) contains 24 newly written messages, 13 fictional tickets, fresh references and zero-only placeholders for masking tests. It exercises the same routes and priorities as the supplied sample. The original inbox stays outside Git.

| Command | Input | Local results |
|---|---|---|
| `pnpm demo` | Synthetic | `data/demo.db` and `out/demo/` |
| `pnpm evaluate` | Synthetic, reports only | `out/demo/` |
| `pnpm demo --client` | Original supplied snapshot, local only | `data/kelvin.db` and `out/client/` |
| `pnpm evaluate --client` | Original supplied snapshot, reports only | `out/client/` |
| `pnpm evaluate:ai` | Synthetic, explicit opt-in | `out/ai/comparison.json` |
| `pnpm evaluate:challenge` | 16 labelled scenarios, offline | `out/ai/challenge-offline.json` |
| `pnpm evaluate:challenge --live` | Same scenarios with explicit OpenAI opt-in | `out/ai/challenge.json` |

For the two local client commands, keep the supplied file at `../data/client-inbox.json` relative to this repository. Its fingerprint must match the reviewed version. Stop the current dev server before switching. Separate cookies and databases keep reviews independent. The production app and Turso seed use the synthetic fixture.

## Review workspace

Open [the inbox](http://127.0.0.1:3000) after seeding. The most urgent message appears first, then the oldest within each priority. All times use India Standard Time. Use the sidebar to choose a queue or team, then narrow the results by priority, route or search. Changing the sidebar view clears search and filters.

- Start with **m11**. Record the Safety handoff, then mark the local task reviewed. Use **Flag correction** to note a concern without removing the specialist. The demo never contacts the team.
- Press `/` and search for **m17**. Compare the visit slot and export age with the proposed reply. Try **Edit**, select a greeting or closing, choose a reason and approve the edit. Reload, search again and expand **Original draft** and **Audit history**. You can also approve the original, reject a pending draft or reroute for manual review.
- Search for **SR-81012** in the synthetic demo. Select any of the three related messages to follow the dispatch escalation. Matching references do not verify sender identity.

Use the up and down arrows to change selection. On small screens, open a message to read it and return with the back arrow. The filter menu includes **Review state**. Queue and route counts describe the original recommendations. Team filters follow the current assignment.

### Operations

Choose **Operations** in the sidebar or mobile menu. The overview always uses the full inbox. Select a queue, the critical message or an individual correction to inspect the original evidence. **Back to inbox** restores your current selection and filters.

- **Your reviews** counts the latest valid approvals, edited approvals and rejections. The unchanged rate divides original approvals by these decisions. A reroute supersedes a draft decision. Correction history retains every event with a reason. Task counts are separate from message counts.
- **Policy preview** compares the original recommendations against tighter limits. In the synthetic demo, try 60 minutes. Seven of seven candidates exceed the age limit, up from six. The original export has different timestamps and all seven already exceed two hours. Try second-contact escalation and inspect m22. It would move to urgent review, leaving six visit candidates. No message qualifies for sending. Verification and live service data are still missing.
- **Save preview** persists a version in your workspace. **Reset preview** restores the baseline without clearing reviews. A full **Reset my demo** also clears saved settings. Unsaved changes survive switching views until reload. No preview changes actual routing, approval rules or delivery.
- **Weekly capacity** applies the routine draft share to 1,800 messages. One to three minutes saved per routine draft would give 10–30 gross hours a week at this mix. These are adjustable assumptions. Measure actual time, errors and rework across representative weeks before budgeting.

The [preview calculation](src/core/operations.ts) uses the existing masked inbox, including newer contacts. It needs no provider calls. The [server](src/server/db/reviews.ts) validates limits, checks ownership and revision, and records each save atomically. Each visitor has a separate preview.

### Reviews and corrections

Approval records a local judgement about wording. **No emails are sent and no service tickets are updated.** Factual clauses stay locked. Reject a wrong fact or reroute for investigation. An operational check or unverified duplicate contact keeps approval blocked even after a local task is reviewed. Rerouting supersedes any approval and creates a pending manual task. Protected assignments allow a correction flag instead of reassignment.

The first save starts a private demo in the current browser. Use a private window for a second visitor. **Reset my demo** clears this browser session’s reviews, tasks and audit history across tabs. The baseline stays intact. Local workspaces have no server expiry by default. The browser cookie lasts up to a year. Hosted sessions default to 24 hours. Set `DEMO_TTL_HOURS` to an integer from 1 to 8760 to override expiry.

- The [POST handler](src/app/api/review/route.ts) checks the origin, body size and allowed fields. A random HttpOnly cookie identifies the visitor. The database retains only a hash of its secret.
- The [review service](src/server/db/reviews.ts) reloads the selected decision, checks ticket evidence and validates [allowed actions](src/core/review.ts). An operation ID deduplicates retries. Stale edits require a reload. A changed evidence fingerprint invalidates an earlier approval.
- One transaction updates the task or appends a review and records the audit event. The timeline shows revision, time, team changes, reason and policy version. Edited text is stored separately from the original. The demo identifies reviewers by session only. Real operations need staff authentication, access controls and a retention policy.

The [server query](src/server/db/inbox.ts) reads the masked sample for the current policy and analysis versions. Its fingerprint pins the reviewed fictional export so a new import cannot silently replace the demo. The browser filters this bounded queue locally. A larger authenticated inbox will need server-side filtering, pagination and a separate detail query.

## Offline decision engine

Run `pnpm evaluate` after installing the locked dependencies. It runs without a database, provider key or network connection. Open `review.csv` in the selected output directory for the queue and `triage.json` for masked evidence, contact history, reasons and delivery blockers.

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

Run `pnpm test` to compare each synthetic decision against [eight expected fields](fixtures/expected-decisions.csv). Only the [fixture tests](tests/decisions.test.ts) read those expectations. The [challenge tests](tests/policy.test.ts) use fresh references and conflicting requests. Matching the sample does not establish performance on new mail. A next evaluation should use unseen messages, especially mixed intents, negation and less common Hinglish phrasing.

## Optional AI comparison

The review workspace, imports and standard reports always use offline rules. An explicit local command compares these decisions with model-assisted analysis on the pinned synthetic fixture. The original inbox has no model path. There is no browser inference endpoint.

1. Set `AI_ENABLED=true`, `AI_MODEL=gpt-6-luna` and `OPENAI_API_KEY` in the ignored `.env.local` file. See [.env.example](.env.example). Keep keys out of shell arguments and public environment variables.
2. Run `pnpm evaluate:ai` without arguments. This can incur charges for up to 20 requests to [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) directly through the [OpenAI Chat Completions API](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create). Each request sets `store: false` and `reasoning_effort: "none"`, with an eight-second deadline and a 600-token completion limit. The runner processes up to three at a time with no application retries.
3. Inspect `out/ai/comparison.json`. Each row has a baseline, findings, proposed decision, latency and reported usage. `changed` tracks changes to priority, route, owner or primary action. Check `meteredCalls` against `calls` before interpreting token totals. The process exits unsuccessfully if no model response validates. Check the provider's invoice for actual spend.

The [input gate](src/core/semantic.ts) keeps document, hazard, conduct, legal, injection, uncertain-redaction and oversized cases local. It masks contact details and replaces references. The [adapter](src/server/ai/openai.ts) sends one subject, body, language hint and schema version. It cannot retrieve tickets or generate operational text. Findings must match the allowed schema and cite exact excerpts. A matching quote alone cannot prove the interpretation.

The [comparison](src/server/ai/compare.ts) retains local signals. A new hazard can raise the priority. Ambiguity or a material conflict requires human review. Missing, malformed or late responses fall back to local policy and validated templates. No comparison writes to SQLite. The [AI tests](tests/ai.test.ts) use simulated responses.

After a successful `pnpm evaluate:ai`, reload the local synthetic demo and open **AI comparison** under **Review decision**. The [reader](src/server/ai/insights.ts) checks the fixture, model, language hint and evidence, then recomputes the comparison with current rules. It never applies a saved decision. The panel stays hidden without a compatible report, in production and in the original client workspace. The first live run returned 20 valid analyses, kept four messages local and changed zero primary decisions. On m15 the model missed a reported wait. The local escalation stood.

### What did the challenge reveal?

Run `pnpm evaluate:challenge` for the [hand-labelled cases](fixtures/challenges.ts). With the same local credentials as above, append `--live` to compare up to 12 requests. The current fixture sends ten and keeps six local. A partial live run saves results and exits nonzero. A completely failed run preserves the previous live report. Check the console before using it.

- **Paired** scores compare validated responses on the same messages. Model-only uses its labels with the same deterministic ticket policy. Status and arrival count as one visit enquiry. Intent accuracy requires the entire set to match.
- **Full set** includes protected messages and local fallbacks. Missed handoffs count expected human reviews routed elsewhere. Missed urgency counts priorities below the expected P0 or P1. Selective simulation reuses results to estimate skipping short routine enquiries without another request.
- **Observed run** · Nine of ten model responses validated. The negated cancellation failed validation and went to a person. The hybrid routed 15/16 correctly versus 14/16 for the rules at that point. The model caught a repeat repair. After adding local protection for that pattern, offline replay also reached 15/16. A misspelled cancellation still gets a conservative human check. These are development cases, so test on independently labelled unseen mail before automating.
- **Cost** · The challenge used 3,606 input and 583 output tokens, about $0.000652 at [standard short-context rates](https://developers.openai.com/api/docs/models/gpt-6-luna). The 24-message demo used about $0.001227 in model fees. Estimates exclude caching, regional adjustments, infrastructure and review time. Missing metering produces a null estimate.

Re-run `pnpm demo` after the offline-v2 analysis upgrade. Older decisions and reviews remain in the database under their original version. The active queue starts a fresh review history.

## Local setup

For manual development, run these commands instead of the bootstrap.

```sh
pnpm install --frozen-lockfile
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Open [localhost:3000](http://localhost:3000). No credentials are required. The [home page](src/app/page.tsx) loads the [workspace](src/components/inbox/workspace.tsx) at request time.

## Database

`pnpm db:migrate` creates `data/demo.db` by default, applies pending [migrations](drizzle/) and checks foreign key integrity. The directory is created automatically. The initial migration creates eight empty application tables.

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

Use the [short deployment guide](DEPLOYMENT.md). Set `DATABASE_URL` and `DATABASE_AUTH_TOKEN` in `.env.local` and run `pnpm db:prepare` from a trusted local shell for a new Turso target or a schema update. This migrates the database and seeds only the synthetic demo. Vercel uses the default Next.js build, with no migration or seed command.

The configured Turso database passed readback, review persistence, visitor isolation and reset checks. Vercel deployment is pending.

## Checks

Run `pnpm test`, `pnpm lint`, `pnpm typecheck` and `pnpm build` inside this directory. The database tests apply the real migration to isolated in-memory SQLite databases and require no credentials. Use `pnpm start` to serve a production build.

The [review tests](tests/reviews.test.ts) cover approval guards, stale evidence, session isolation, retry and rollback. For the [inbox](e2e/inbox.pw.ts) and [review](e2e/reviews.pw.ts) browser checks, run `pnpm exec playwright install chromium` once, then `pnpm test:e2e`. To use an existing Chrome installation instead, set `CHROME_CHANNEL=chrome` in the test environment. Playwright creates a fresh SQLite database under `out/`, builds the app, serves it on port 3101 and stops the server afterward. Generated databases and failure details stay under the ignored `out/` directory.
