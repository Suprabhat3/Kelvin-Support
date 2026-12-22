# How a message becomes a review decision

[Run locally](../README.md) · [24 outcomes](DECISIONS.md) · [Test evidence](VERIFICATION.md) · [Production plan](SCALE.md)

A shared TypeScript engine produces the initial decisions for both reports and the review workspace. It has no database, HTTP or model dependency. The Next.js application reads stored recommendations and adds each visitor’s review history. The optional model comparison runs in a separate local process.

```mermaid
flowchart TD
    A[Public fixture or local supplied snapshot] --> B[Validate, mask and sort]
    B --> C[Exact ticket lookup and receipt-time context]
    C --> D[Local intents, risks and evidence]
    D --> E[Priority, route, owner and tasks]
    E --> F[Validate template and check eligibility]
    F --> G[JSON and CSV]
    F --> H[(SQLite or Turso via Drizzle)]
    H --> I[Next.js inbox and Operations]
    I --> J[Validate review, revision and evidence]
    J --> K[Session history and audit events]
    K --> H
    L[Synthetic CLI only] --> M[Input restrictions and masking]
    M --> N[Optional OpenAI classification]
    N --> O[Validate quotes and combine with local signals]
    D -. baseline .-> O
    O --> P[Compare using the same policy]
    P --> Q[Local comparison report]
```

The comparison has no write path to stored decisions. No branch sends email, forwards cases or changes a service ticket.

## Follow the code

| Step | Entry point | What to inspect |
|---|---|---|
| Choose the sample | [readSample](../scripts/sample.ts), [fingerprints](../src/server/sample.ts) | Each input must match its reviewed snapshot. The original file is local only. |
| Validate and minimise | [ingestion](../src/core/ingest.ts), [redaction](../src/core/redact.ts), [references](../src/core/references.ts) | Reject malformed batches and duplicate IDs. Mask supported phone, email and Aadhaar patterns. Parse the subject and body. |
| Resolve context | [buildContexts](../src/core/context.ts) | Index tickets once. Use exact references, a stable receipt order and Asia/Kolkata visit windows with an inclusive start and exclusive end. A related reference cannot verify identity. |
| Detect signals | [analyse](../src/core/analyse.ts) | Collect multiple intents, risks, language hints and supporting evidence. Preserve a second concern even when a routine lookup matches. |
| Select work | [decide](../src/core/decide.ts) | Collect tasks before choosing the primary owner and priority. Safety has precedence. Ambiguous or unsupported situations require human attention. |
| Render and check | [templates](../src/core/draft.ts), [replay](../src/core/replay.ts) | Insert validated fields into English or supported Hinglish templates. Failed validation falls back to human review. No free-form customer text is inserted. |
| Assess future delivery | [evaluateShadow](../src/core/shadow.ts) | Compute category fit and explicit blockers independently of drafting. A passing simulation still has no sender. |
| Export or persist | [report](../src/core/report.ts), [seed](../src/server/db/seed.ts) | Export chronological decisions or store the same replay transactionally. The expected CSV belongs only to tests. |
| Review | [inbox query](../src/server/db/inbox.ts), [workspace](../src/components/inbox/workspace.tsx), [review state](../src/core/review.ts) | Sort the queue by urgency. Surface newer messages, held drafts, corrections, original text and supporting evidence. |
| Save or simulate | [POST handler](../src/app/api/review/route.ts), [review service](../src/server/db/reviews.ts), [metrics](../src/core/operations.ts) | Validate actions on the server. Store changes and audit events together. Simulations never rewrite the baseline. |

## Three decisions worth tracing

**m11 and m13.** A hazard takes priority even without a ticket. The safety case gets a specialist task and no draft. A cancellation request by itself gets an acknowledgement and a verification task. When both appear in the same message, the engine keeps the cancellation task behind the safety handoff. See [competing requests](../tests/policy.test.ts).

**m14 and m21.** A partial number could match the wrong customer. Ask for the complete reference. A structurally valid number missing from the export deserves an internal lookup first. Neither path guesses a ticket.

**m01 → m07 → m15.** Each contact gets its own decision. The first same-day enquiry warrants a dispatch check. The second is urgent even before the booked window starts. The third arrives during the window. No update claims a technician is on the way. Replay only sees earlier contacts. The review screen can later hold an old suggestion when a newer enquiry is visible.

## What the model can influence

The [local comparison](../src/server/ai/compare.ts) computes the offline baseline first. It sends at most three eligible synthetic messages concurrently to the [OpenAI adapter](../src/server/ai/openai.ts), one message per request. The adapter uses GPT-6 Luna, structured output, `store: false`, a 600-token completion limit and an eight-second deadline. There is one attempt per message.

- **Kept local** — document concerns, hazards, conduct, legal threats, suspected injection, uncertain redaction, detected Aadhaar numbers and inputs over 2,000 characters. The original inbox has no model command.
- **Model input** — masked subject and body with references replaced, a language hint and schema version. The model gets no service database, tools or customer-facing writing task.
- **Model output** — [validateFindings](../src/core/semantic.ts) checks allowed labels and verbatim evidence. A valid quote can still be misinterpreted. New risks accumulate. Ambiguity or a material disagreement in intent triggers review. The policy chooses the outcome and preserves an urgent handoff against a downgrade.
- **Failures** — on invalid output, timeout or an unavailable provider, the comparison retains local findings. The [development-only reader](../src/server/ai/insights.ts) rechecks saved findings against the synthetic sample and recomputes the comparison. No inference endpoint exists in the UI.

See [the measured comparison](VERIFICATION.md#what-the-model-added) for a case the model missed and one that improved the rules.

## Storage and review boundaries

The [Drizzle schema](../src/server/db/schema.ts) and [SQL migration](../drizzle/0000_initial_support.sql) define eight tables. Local SQLite and hosted Turso have independent data.

| Shared baseline | Private to a visitor |
|---|---|
| `messages` and `tickets` hold the masked snapshot and selected service facts. | `workspaces` identifies a session and stores expiry, revision and preview settings. |
| `decisions` holds versioned recommendations, evidence and blockers. | `reviews` records draft decisions and edits. `actions` tracks task progress. |
| `drafts` preserves the original versioned wording. | `audit_logs` records events, reasons, revisions, policy and retry identifiers. |

An identical import adds no duplicate decisions. A policy or analysis upgrade creates a new active version. Previous history stays tied to the old version. Bump the analysis version for analysis or template changes and the policy version for decision changes.

1. The first write creates a workspace. A random HttpOnly cookie identifies the session. Only a hash of the secret is persisted. The server checks the origin, JSON schema, 4 KiB request limit and session. Per-instance throttling supplements the [deployment controls](../DEPLOYMENT.md).
2. Approval records a judgement about the proposed wording. Only listed greetings and closings can change. Reject an incorrect fact or reroute the work. A protected owner can receive a correction flag without losing the case.
3. The server checks the evidence fingerprint and revision. It reconstructs edits and deduplicates retries by operation ID. A stale tab cannot overwrite a newer review. Changed evidence invalidates the previous approval. A reroute supersedes the earlier draft decision.
4. A task moves from pending to in progress to reviewed. Marking a task reviewed does not verify a refund, cancel a visit or clear an external check. Each case allows up to 100 review events per workspace. Preview saves have their own 100-version limit.
5. Reset clears only this visitor’s demo history and preview. Hosted sessions expire after 24 hours by default. Set `DEMO_TTL_HOURS` to 1–8760 to override. The [cleanup route](../src/app/api/cron/cleanup/route.ts) handles expired workspaces. Local sessions default to no server expiry and a one-year cookie.

The application is a bounded demonstration. Pattern masking is incomplete, visitor cookies do not establish staff identity and resettable demo history cannot serve as a permanent compliance record. See [what a live pilot requires](SCALE.md#how-to-grow-the-current-implementation).
