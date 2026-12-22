# All 24 inbox decisions

[Run the replay](../README.md#run-the-demo) · [Decision logic](ARCHITECTURE.md) · [Checks](VERIFICATION.md)

This is a hand-written summary of the supplied inbox. The public [synthetic messages](../fixtures/demo.ts) use the same message labels, priorities, owners and routes, with different wording, timestamps and references. This table omits ticket numbers, message bodies and draft text. Neither this file nor the [test expectations](../fixtures/expected-decisions.csv) feeds the engine.

## Results at receipt

The 24 messages produced 24 decisions. **16 messages** matched a service ticket exactly. Multiple contacts can match the same ticket. The 13 exported tickets include two marked closed. The engine uses each message’s receipt time in India, so rerunning next week leaves these results unchanged.

| ID | Priority | Route | Owner | Draft | Evidence and next step |
|---|---|---|---|---|---|
| m01 | P2 | ACTION | DISPATCH | Check | Same-day visit, before the slot. Check arrival with dispatch. |
| m02 | P2 | TEAM | REFUNDS | Check | An order reference needs a payment lookup. |
| m03 | P1 | HUMAN | ESCALATIONS | None | A repair failed again after closure. Keep the callback request with the complaint. |
| m04 | P2 | ACTION | DISPATCH | Check | No technician assigned. Request allocation and avoid an arrival estimate. |
| m05 | P3 | READY | SUPPORT | Routine | Quote the recorded future visit window. |
| m06 | P4 | TEAM | FINANCE | None | Assign the supplier invoice enquiry to Finance for review. |
| m07 | P1 | HUMAN | DISPATCH | None | Second contact about today’s visit. Escalate even though the slot has yet to start. |
| m08 | P2 | ACTION | WARRANTY | None | Sensitive document enquiry. Keep local and verify documents through an approved channel. |
| m09 | P3 | READY | SUPPORT | Routine | Use the booked date and slot from the matched ticket. |
| m10 | P3 | READY | SUPPORT | Routine | Waiting for a part. No date or ETA is available. |
| m11 | P0 | HUMAN | SAFETY | None | Burning smell. Prioritise immediate specialist review even without a reference. |
| m12 | P3 | READY | SUPPORT | Routine | Future visit. A later message on this reference puts approval on hold. |
| m13 | P2 | ACTION | DISPATCH | Check | Acknowledge the cancellation request without claiming it succeeded. |
| m14 | P3 | CLARIFY | SUPPORT | Clarify | Incomplete reference. Ask for the full number without guessing. |
| m15 | P1 | HUMAN | DISPATCH | None | Third contact, now inside the visit window. Ask dispatch to investigate. |
| m16 | P4 | SUPPRESS | NONE | None | Sales outreach only. Retain a decision and take no support action. |
| m17 | P3 | READY | SUPPORT | Routine | Give the recorded date and time range for tomorrow’s visit. |
| m18 | P2 | TEAM | REFUNDS | Check | Order found in the subject. Verify the refund in the payment system. |
| m19 | P3 | READY | SUPPORT | Routine | Give the upcoming appointment details from the exact match. |
| m20 | P1 | HUMAN | FIELD_OPS | None | Report of an unofficial payment request. Investigate despite ticket closure. |
| m21 | P2 | LOOKUP | SUPPORT | None | Valid reference absent from this export. Look it up internally. |
| m22 | P3 | READY | SUPPORT | Routine | Second enquiry on m12’s booking. Verify the relationship before approval. |
| m23 | P3 | TEAM | INSTALLATION | None | Check installation policy with the booking team. |
| m24 | P3 | READY | SUPPORT | Routine | Normalised reference matches. Use the supported Hinglish visit template. |

## How to reconcile the counts

- **Routes** sum to 24. READY 8, HUMAN 5, ACTION 4, TEAM 4, CLARIFY 1, LOOKUP 1 and SUPPRESS 1. Priorities P0 through P4 contain 1, 4, 7, 10 and 2 messages respectively.
- **14 drafts** consist of eight routine replies, five acknowledgements requiring an external check and one clarification. Ten cases have no draft. A route describes responsibility. A draft describes available wording.
- **Seven drafts can be approved locally** in a fresh workspace. Six routine replies plus the clarification pass the review checks. The five external checks and both sides of the m12/m22 pair remain on hold. The later contact changes the review hold on m12 while preserving its original recommendation.
- **Seven future-visit candidates** are a different group. They are m05, m09, m12, m17, m19, m22 and m24 across six tickets. The waiting-for-parts case is outside this category. Every candidate lacks a verified sender, ownership, thread and live source. **Zero eligible, zero sent.**

## Inspect the full output

After `pnpm demo`, inspect `out/demo/triage.json` and `out/demo/review.csv`. With the supplied file available locally, [replay the original](../README.md#replay-the-supplied-inbox) to produce the equivalent files under `out/client/`.

- JSON includes the source fingerprint, export time, policy and analysis versions, totals, delivery flag and chronological `decisions`. Inspect `evidence`, `reasons`, `actions`, `draft`, `validation` and `shadow.blockers` for a decision.
- CSV starts with `message_id`, `reference`, `priority`, `owner`, `route`, `primary_action`, `scheduled_candidate` and `eligible_now`. It also includes response mode, tasks, reasons, draft text, validation, blockers and timestamps. The [writer](../src/core/report.ts) quotes cells and guards against spreadsheet formulas.
- The reports describe the original replay. Approvals, revisions and policy previews live separately in the database. Keep reports private even after masking.
