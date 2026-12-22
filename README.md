# Kelvin Support

**[Open the live demo](https://kelvin-support-v1.vercel.app)** · [Read the client note](NOTE_TO_CLIENT.md) · [See all 24 decisions](docs/DECISIONS.md)

The demo uses invented examples. Start with **m11** for a safety escalation or **m17** to review a draft.

Kelvin’s three agents receive about 1,800 emails a week. They asked for automatic replies by Monday. I built a review queue that reads a day of mail, matches service tickets, prioritises urgent work and drafts replies where the evidence supports them.

**24 emails assessed · 14 drafts · 5 urgent cases · 0 eligible for automatic replies**

The first message in the queue reports a burning smell. The most useful response is getting that case to a person quickly. The same inbox contains routine appointment questions that agents can handle with a checked draft. This application records reviews and corrections without sending email or changing service tickets.

[Architecture](docs/ARCHITECTURE.md) · [Tests and AI results](docs/VERIFICATION.md) · [Scale and cost](docs/SCALE.md) · [Deployment](DEPLOYMENT.md)

## Run the demo

From the Git root, with Node.js 22.18.0 and pnpm 12.26.0 installed, run

```sh
pnpm demo
```

Open the URL printed by Next.js, usually [127.0.0.1:3000](http://127.0.0.1:3000). Stop with Ctrl+C. The [bootstrap](scripts/demo.mjs) installs missing dependencies from the lockfile, migrates and seeds local SQLite, writes both reports and starts the workspace. The first install needs registry access or a populated cache. Rerunning preserves reviews. No accounts, API keys, cloud database or sibling directories are required.

The [public fixture](fixtures/demo.ts) contains 24 newly written emails and 13 invented tickets. It reproduces the supplied inbox’s routes and priorities with different references, text and times. The original file, generated reports, databases and credentials stay out of Git.

### Reports without a browser

For a one-shot evaluation from a clean checkout, run

```sh
pnpm install --frozen-lockfile
pnpm evaluate
```

Open `out/demo/review.csv` for one row per message and `out/demo/triage.json` for evidence, reasons, secondary tasks, draft text and delivery blockers. Both commands above finish without a server. The evaluation needs no database or network after installation.

### Replay the supplied inbox

If you have the original file, place it at `../data/client-inbox.json` relative to the Git root. The [loader](scripts/sample.ts) requires the reviewed snapshot. Stop the synthetic dev server before switching.

| Command | Result |
|---|---|
| `pnpm demo --client` | One-command local workspace using `data/kelvin.db` and reports under `out/client/` |
| `pnpm evaluate --client` | After installation, regenerate only `out/client/review.csv` and `out/client/triage.json` |

The supplied inbox stays local. The synthetic and original workspaces use separate databases and cookies. Masked reports can still identify cases through references, dates and excerpts. Keep them private.

## What the replay found

Both inputs produced the same totals. Sixteen messages matched a service ticket exactly. All eight expected fields matched for 24/24 messages in each replay. [Inspect the decisions by message ID](docs/DECISIONS.md).

| Primary route | Messages | Agent’s next step |
|---|---:|---|
| READY | 8 | Review seven appointment replies and one parts update |
| HUMAN | 5 | Investigate one P0 safety case and four P1 escalations |
| ACTION | 4 | Check dispatch, assignment, warranty documents or cancellation |
| TEAM | 4 | Refer to Refunds, Finance or Installation |
| CLARIFY | 1 | Ask for a complete reference |
| LOOKUP | 1 | Investigate a valid reference missing from the export |
| SUPPRESS | 1 | Take no support action on a sales pitch |

**Drafting, approval and delivery are separate decisions.** Eight routine drafts, five acknowledgements requiring checks and one clarification make 14 drafts. Agents can approve six routine drafts and the clarification locally. Two routine drafts concern the same booking and remain on hold.

Seven future-visit enquiries across six tickets are candidates for a later automation trial. The supplied export cannot verify sender identity, ticket ownership, conversation history or current dispatch information. **Zero are eligible. Zero were sent.**

## Review workspace

1. **Open m11.** Inspect the safety evidence and record a handoff. A correction flag preserves the specialist assignment. No customer reply is available.
2. **Press `/` and search for m17.** Compare the slot with the draft. Choose **Edit**, adjust the greeting or closing, pick a reason and approve. Reload and inspect **Original draft** and **Audit history**. Incorrect facts require rejection or investigation.
3. **Follow m01 → m07 → m15.** One appointment generated three enquiries. The second contact already needs urgent dispatch review. The third arrives inside the visit window. Each keeps a separate history.
4. **Open a private window.** Review m17 there and reload both windows. **Reset my demo** clears only the current visitor’s reviews, tasks and saved preview.

Use the arrow keys to change selection. Filter by team, priority, route or review state. On mobile, open a message and use the back arrow to return to the queue. Times are shown in India Standard Time.

## Operations

Open **Operations** for the full inbox. Queue totals describe original recommendations. Review metrics use the latest valid decisions. The unchanged approval rate divides approvals without edits by reviewed drafts, including edits and rejections in the denominator. Corrections retain their reason and history.

Try a 60-minute freshness limit. All seven candidates now exceed it in the synthetic demo, up from six at two hours. In the supplied export all seven already exceed two hours. Escalating second contacts adds m22 to urgent review and leaves six visit candidates. Saving a preview changes only your workspace settings. **Reset preview** preserves reviews.

The [weekly capacity estimate](docs/SCALE.md) projects 600 routine drafts at the same mix. A hypothetical one to three minutes saved per draft yields 10–30 gross hours a week. No time saving has been measured.

## Engineering guide

The Next.js App Router workspace and CLI share a TypeScript [replay engine](src/core/replay.ts). Rules determine urgency, ownership, supported facts and holds. Templates supply the wording. The [architecture guide](docs/ARCHITECTURE.md) maps the code, data flow, API protections and review lifecycle.

**AI is optional.** The local [OpenAI comparison](docs/VERIFICATION.md#optional-live-reproduction) uses GPT-6 Luna on synthetic examples only. Twenty valid analyses changed no primary decisions on the 24-message fixture. On harder examples the model caught a recurring repair that the rules missed. After a rule change, the offline engine routed 15/16 correctly. The remaining miss was a misspelled cancellation referred for human review.

### Database

Drizzle uses `data/demo.db` for the local demo and Turso for the hosted synthetic demo. They do not synchronise. For manual development without hosted credentials, run `pnpm install --frozen-lockfile`, `pnpm db:migrate`, `pnpm db:seed` and `pnpm dev` in order. For schema changes, edit the [schema](src/server/db/schema.ts), run `pnpm db:generate --name=describe_change`, review the [SQL and metadata](drizzle/) and test migration on a populated copy. Keep existing migrations intact.

Turso migration, synthetic readback, review persistence, isolation and reset were tested. The Next.js build never runs migrations or seeds. See the [deployment checklist](DEPLOYMENT.md#before-sharing-the-demo) for the separate Vercel checks.

### Checks and limitations

```sh
pnpm test
pnpm evaluate:challenge
pnpm lint
pnpm typecheck
pnpm build
```

A fresh clone passed the one-command demo check. **123 tests and 12 browser tests passed.** See [verification](docs/VERIFICATION.md) for browser setup, observed results, limitations and how Codex was used.

**What I would change next** — connect a read-only dispatch feed and test whether a verified update reduces repeat enquiries like m01, m07 and m15. Measure this on unseen conversations alongside agents before expanding automation. Live intake, staff accounts and delivery are outside this demo.
