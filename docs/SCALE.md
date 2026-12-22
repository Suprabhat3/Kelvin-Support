# Planning for 1,800 emails a week

[Operations walkthrough](../README.md#operations) · [Model evaluation](VERIFICATION.md#what-the-model-added) · [Implementation](ARCHITECTURE.md)

**Start with three agents reviewing suggestions.** The first constraint to measure is how long a case takes to resolve. At 1,800 messages a week and 120 combined staff hours, the team has four minutes per email if it spends every working minute on mail. Meetings, callbacks and investigations reduce that allowance. A faster classifier alone cannot tell us whether the team can keep up.

## What the sample can tell us

The brief says Thursday. The 24 messages are dated Friday, 11 December 2026. A six-day week at the stated volume would average 300 messages per day. Ask whether this was a filtered export, whether 1,800 covers several inboxes and how many messages concern the same issue. Collect representative weeks before forecasting staffing.

| Planning input | Calculation | Interpretation |
|---|---|---|
| Monthly volume | 1,800 × 52 ÷ 12 = 7,800 | Average month |
| Average arrival rate | 1,800 ÷ 48 staffed hours = 37.5/hour | Assuming six eight-hour days of coverage |
| Example burst | 10 × 37.5 ÷ 60 = 6.25/minute | Scenario to test, no measured peak |
| Routine drafts | 1,800 × 8/24 = 600/week | Assumes the same mix of messages |
| Gross time released | 600 × 1–3 minutes ÷ 60 = 10–30 hours/week | Assumes a net reduction per routine reply before wider rollout overhead |

[Operations](../src/components/inbox/operations.tsx) exposes the weekly assumptions. The calculation includes all routine drafts, even the two held for related contacts. Using just the six immediately reviewable routine drafts gives 450 per week and **7.5–22.5 hours** at the same assumed saving. Time each review, correction and handoff before counting any of this as savings.

The [batch import test](../tests/seed.test.ts) loads 1,800 synthetic contacts and replays them without creating duplicate rows. It repeats one message with different IDs. This checks database batching and replay behaviour. It cannot establish throughput for a live mailbox or the quality of 1,800 different decisions.

## Monthly cost worksheet

All figures are in USD. The offline workflow uses **zero model calls**. The optional model experiment measures classification only. The following uses the rates encoded in the [comparison calculator](../src/server/ai/compare.ts) for the recorded run, $0.10 per million input tokens and $0.50 per million output tokens. Recheck the [model rate card](https://developers.openai.com/api/docs/models/gpt-6-luna) before budgeting.

```text
Observed synthetic batch    20 metered calls for 24 messages
Model estimate per batch    (7,286 × 0.10 + 997 × 0.50) / 1,000,000 = $0.0012271
Monthly batches             7,800 / 24 = 325
Monthly calls               325 × 20 = 6,500
Monthly model estimate      325 × $0.0012271 = $0.3988075
```

| Scenario | Hosting and data | Classification | Total before labour |
|---|---:|---:|---:|
| Local replay on an existing machine | $0 incremental cloud spend | $0 | $0 |
| Hosted review, as implemented | $25 allowance | $0 | $25 |
| Hosted plus optional classification at the observed mix | $25 allowance | ~$0.40 | ~$25.40 |
| Longer mail, 6,500 calls averaging 2,000 input and 300 output tokens | $25 allowance | ~$2.28 | ~$27.28 |

The $25 is an illustrative combined allowance for application hosting and database service. Replace it with actual plan fees and usage. The short synthetic messages, single attempts and small responses make the observed model estimate a weak predictor of real traffic. Add storage growth, retries, monitoring, support licences, integration work and taxes separately. Track token usage per successful and failed call and reconcile it with invoices.

**Staff effort dominates this example.** At three minutes of total handling per message, 7,800 emails require 390 hours a month. At an illustrative loaded cost of $10 per hour that is $3,900 in team time, or about $3,925 including the hosted allowance. This is the total workload at an assumed handling time. For incremental cost, compare against the same team's measured baseline and include training, exception review and rework.

## How to grow the current implementation

Keep the [decision engine](../src/core/replay.ts) shared. Start with one application, an intake worker and durable job storage. Test recovery and workload before adding more services.

| Current boundary | Next implementation | Test before relying on it |
|---|---|---|
| Pinned JSON replay | Receive mailbox events or poll with a cursor. Store a unique tenant, mailbox and provider message ID before acknowledging intake. | Deliver the same event twice and restart midway. Expect one decision per version and no skipped mail. |
| Snapshot and related references | Read verified sender, thread, ownership and current service records. Add refund and booking sources independently. | Refuse disclosure on mismatched identity, a stale record or a newer message. |
| Synchronous evaluation | Run local safety checks first. Queue optional inference with bounded concurrency, backoff, retry limits and a failed-job queue. | Simulate a provider outage. Urgent work stays visible and agents can still review cases. |
| Full demo queue and private sessions | Add staff sign-in, role and team checks, shared assignment, retention limits, indexed server-side filtering and pagination. | Test simultaneous claims, permission boundaries, deletion and audit recovery. Measure queue age and database latency at peak load. |
| No delivery | Only after approval, add a separate sender with a unique delivery key, a final check of the latest facts and an independent stop control. | Replay retries, change a slot after approval and disable delivery mid-batch. Confirm no duplicate or outdated email. |

## Pilot and decision to expand

1. **Run alongside the agents.** Keep the existing support process. Confirm who owns safety, conduct and repair escalations, agree response targets and check every urgent case. Independently label a random sample of ordinary mail to catch missed risks. Include English, Hinglish, negation and mixed requests.
2. **Measure assisted review.** Compare handling time, first human action, incorrect facts, wrong routes and repeat contacts per booking with a comparable baseline. Report unchanged approvals divided by current reviewed drafts, alongside rejection and correction counts. Review rejected and missed cases with an agent before turning them into regression tests.
3. **Limit the first automation trial.** Only consider scheduled visits after the client approves the wording, data processing and release criteria. Require verified ownership and thread, a current schedule, resolved duplicates, no outstanding intervention and a validated template. A two-hour freshness limit is a proposal. Agree it with dispatch.
4. **Stop on critical failures.** A missed hazard, wrong-recipient disclosure or duplicate delivery should pause the trial and return cases to human review. Investigate, add a regression test and get sign-off before restarting.

One useful experiment is to compare repeat enquiries per appointment with and without a verified dispatch update. A booked time window alone cannot establish a delay. The present demo has no live mailbox, dispatch feed, staff accounts or sender.
