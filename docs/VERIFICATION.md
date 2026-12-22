# Verification and known limits

[Run the workspace](../README.md) · [Expected outcomes](DECISIONS.md) · [Engine](ARCHITECTURE.md) · [Cost worksheet](SCALE.md)

## Reproduce the offline checks

Run these from the Git root with Node.js 22.18.0 and pnpm 12.26.0. These commands finish without starting a persistent server. No API key, external database or original sample is needed. The first install requires registry access or a populated cache.

```sh
pnpm install --frozen-lockfile
pnpm evaluate
pnpm evaluate:challenge
pnpm test
pnpm lint
pnpm typecheck
pnpm build
```

For browser tests, install Chromium once and run Playwright.

```sh
pnpm exec playwright install chromium
pnpm test:e2e
```

Alternatively set `CHROME_CHANNEL=chrome` to use an existing Chrome installation. [Playwright](../playwright.config.ts) starts a production build on loopback port 3101 with its own SQLite database under `out/`. Stop any dev server in the same checkout before building. On Windows, Next.js needs permission to create junctions for the native database dependency.

## What was checked

The application code tested was Git revision `93eb1d8`, policy `kelvin-v1` and analysis `offline-v2+templates-v1`. The following are observed local results. The original comparison also needs the separately supplied inbox and the private hand-reviewed expectations.

| Check | Result | Evidence |
|---|---|---|
| Fresh local Git clone, no dependencies or credentials, `pnpm demo` | Passed. HTTP 200, m11 and m17 present. Both reports were byte-identical to the standalone evaluation. | [Bootstrap](../scripts/demo.mjs) |
| Synthetic and original replay | Each produced 24 unique message IDs, 14 drafts, 7 candidates, 0 eligible and 0 sent. All eight expected fields matched on 24/24 rows for each input. | [Public expectations](../fixtures/expected-decisions.csv), [comparison tests](../tests/decisions.test.ts), [field definitions](DECISIONS.md#inspect-the-full-output) |
| `pnpm test` | 123 passed across 11 files, 0 failed | [Vitest suites](../tests/) |
| `pnpm lint` and `pnpm typecheck` | Both passed | [Scripts](../package.json) |
| Production build and browser suite | Build passed. 12/12 passed in Chrome with one worker, including mobile layouts. | [Inbox](../e2e/inbox.pw.ts), [reviews](../e2e/reviews.pw.ts), [Operations](../e2e/operations.pw.ts) |
| `pnpm evaluate:challenge` | 15/16 routes correct, 14/16 exact intent sets, zero missed handoffs, one unnecessary handoff, zero model calls | [Scenarios](../fixtures/challenges.ts), [scoring](../scripts/challenge.ts) |
| Turso, separate database check | Migration, synthetic readback, saved review, isolation between two sessions and reset passed. | [Preparation](../scripts/hosted.ts), [review service](../src/server/db/reviews.ts) |
| Vercel | Live site, edge limits and scheduled job remain unverified here. | [Manual checks](../DEPLOYMENT.md) |

The private comparison matched by message ID and checked uniqueness before comparing the first eight CSV fields against the original expectations. Each sample has its own references. The public tests use only the synthetic expectations. Matching reviewed examples checks reproducibility and regressions. It cannot establish accuracy on unseen mail.

## Where failures would matter most

| Failure | Regression coverage |
|---|---|
| Hazard overlooked because the customer also asked to cancel | [Safety precedence and preserved secondary tasks](../tests/policy.test.ts) |
| Wrong ticket, personal details disclosed or unsupported promises | [Ingestion](../tests/ingest.test.ts), [draft and export checks](../tests/decisions.test.ts) |
| Model invents evidence, misses risk or times out | [Simulated provider responses](../tests/ai.test.ts), [revalidated comparisons](../tests/challenge.test.ts) |
| Duplicate imports, lost reviews or partial writes | [Seed replay and rollback](../tests/seed.test.ts), [database integrity](../tests/database.test.ts), [review transactions](../tests/reviews.test.ts) |
| Cross-session access, changed facts or stale tabs | [Snapshot reads](../tests/inbox.test.ts), [review requests](../e2e/reviews.pw.ts) |
| Wrong database or unsafe migration target | [Configuration](../tests/database-config.test.ts), [deployment checks](../tests/deployment.test.ts) |

## What the model added

The following results come from earlier, explicitly authorised synthetic runs. The offline checks above reused no model outputs to decide routes. Live responses and latency may vary.

| Experiment | Observed outcome |
|---|---|
| 24-message synthetic inbox | 20/20 responses validated. Four messages stayed local. Zero changes in route, priority, owner or primary action. Usage was 7,286 input and 997 output tokens. |
| 16 harder cases, original live run | Six protected cases, ten calls, nine valid results, one invalid result. Rules alone matched 14/16 routes. Combined analysis with fallback matched 15/16. Usage was 3,606 input and 583 output tokens. The 95th percentile for ten attempts was 4,435 ms. |
| Same nine validated cases only | Rules matched 7/9 routes, model labels with deterministic policy 9/9 and combined analysis 8/9. Excluding failures and restricted messages makes this a narrower comparison. |
| Current offline rules | 15/16 correct after adding recurring-repair detection. The misspelled cancellation goes to HUMAN instead of ACTION. |

In the inbox, the model missed a reported wait on m15. Local escalation stayed in place. On the harder cases it spotted a failed repair that the original rules missed. That finding became an [offline regression test](../tests/challenge.test.ts). A negated cancellation failed validation during the live run and stayed with a person. A simulation using eight calls instead of ten preserved the full-set score on these cases only.

**Keep model analysis optional.** The development cases informed the rules. The next meaningful comparison needs independently labelled, unseen mail, with missed safety cases and incorrect disclosures reported separately from overall routing accuracy.

### Optional live reproduction

Only run this section if you want to incur model charges. In an ignored local `.env.local`, set `AI_ENABLED=true`, `AI_MODEL=gpt-6-luna` and a private `OPENAI_API_KEY`. See the [placeholder file](../.env.example). Keep secrets out of shell arguments, Git and the hosted demo.

| Command | Input and output |
|---|---|
| `pnpm evaluate:ai` | Synthetic fixture only, up to 20 calls for this version. Writes `out/ai/comparison.json`. Reload the local synthetic demo to inspect **AI comparison** under **Review decision**. |
| `pnpm evaluate:challenge` | Offline. Writes `out/ai/challenge-offline.json`. |
| `pnpm evaluate:challenge --live` | Synthetic challenges with the same opt-in. The recorded run attempted ten calls. Writes `out/ai/challenge.json` if at least one response validates. |

The [inbox command](../scripts/evaluate-ai.ts) exits unsuccessfully if no result validates. The [challenge command](../scripts/evaluate-challenge.ts) also returns a nonzero exit for partial success, even when a report is written. A completely invalid challenge run preserves the prior live report. Check the current console output and compare metered calls with attempted calls before estimating cost.

## Development notes

Codex helped turn the brief into a case-by-case decision table, implement the shared replay, build the review and Operations views, and run the checks above. Three observations shaped the implementation.

- Repeated ticket numbers initially looked like duplicates. The export lacks sender and thread IDs, so the queue keeps distinct decisions and surfaces related contacts for review.
- The first replay routed m20 correctly while leaving its complaint intent unknown. A regression assertion now checks both the route and the intent.
- An unchanged decision count hid a missed wait signal. The comparison now exposes evidence as well as the final decision, and the challenge set tests ambiguous cases separately.

The submission includes a written walkthrough. A screen recording and CI workflow are omitted. The [pilot plan](SCALE.md) identifies work still needed for real mail.
