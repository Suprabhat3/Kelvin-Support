import { useState, type ReactNode } from "react";
import {
  ArrowLeft, ArrowUpRight, ChevronDown, ChevronRight, CircleCheck, LockKeyhole,
  RotateCcw, SlidersHorizontal, Timer,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { policyVersion } from "@/core/decide";
import { previewPolicy, reviewMetrics, type Limits } from "@/core/operations";
import { correctionReasons, statuses, type ReviewedMail } from "@/core/review";
import { baselineLimits } from "@/core/shadow";
import { calendar, inQueue, type Queue } from "./queue";
import type { useReviews } from "./use-reviews";
import "./operations.css";

type Props = {
  inbox: ReviewedMail[];
  menu: ReactNode;
  back: () => void;
  inspect: (id: string) => void;
  queue: (key: Queue) => void;
  preview: ReturnType<typeof useReviews>["preview"];
};

const groups = [
  ["urgent", "Urgent", "#db6067"],
  ["drafts", "Ready drafts", "#6551d5"],
  ["actions", "Needs action", "#de992c"],
  ["referrals", "Team referrals", "#438f94"],
  ["other", "Other", "#9395ab"],
] as const;

function Overview({ inbox, queue, inspect }: Pick<Props, "inbox" | "queue" | "inspect">) {
  const metrics = reviewMetrics(inbox);
  const distribution = groups.map(([key, name, color]) =>
    ({ key, name, color, count: inbox.filter(mail => inQueue(mail, key)).length }));
  const critical = inbox.find(m => m.priority === "P0" && m.review.tasks.some(t => t.state !== "reviewed"));
  return <div className="ops-overview">
    <section className="ops-panel">
      <h2>Inbox breakdown <span>{inbox.length} messages</span></h2>
      <div className="ops-bar" aria-hidden="true">
        {distribution.map(g => <i key={g.key} style={{ flex: g.count, background: g.color }}/>)}
      </div>
      <div className="ops-groups">
        {distribution.map(g => <button key={g.key} onClick={() => queue(g.key)}>
          <i style={{ background: g.color }}/>{g.name}<b>{g.count}</b><ChevronRight size={14}/>
        </button>)}
      </div>
      {critical ? <button className="ops-critical" onClick={() => inspect(critical.id)}>
        <span className="priority" data-priority="P0">Critical</span>
        <span className="truncate">{critical.subject || critical.id}</span><ArrowUpRight size={15}/>
      </button> : <p className="mt-4">No open critical review tasks.</p>}
    </section>
    <section className="ops-panel">
      <h2>Your reviews <span>Current session</span></h2>
      <div className="ops-progress">
        <strong>{metrics.reviewed} <small>/ {metrics.drafts}</small></strong> drafts reviewed
        <span>{metrics.reviewed ? Math.round(100 * metrics.unchanged / metrics.reviewed) + "% unchanged" : "No decisions yet"}</span>
      </div>
      <p>{metrics.drafts} drafts proposed · {inbox.length - metrics.drafts} replies withheld</p>
      <div className="ops-totals">
        <div><b>{metrics.unchanged}</b> Unchanged</div>
        <div><b>{metrics.edited}</b> Edited</div>
        <div><b>{metrics.rejected}</b> Rejected</div>
      </div>
      <p>{metrics.completed} of {metrics.tasks} tasks reviewed · {metrics.rerouted} rerouted · {metrics.flagged} flagged</p>
      {metrics.corrections.length ? <details className="ops-corrections">
        <summary>Correction history ({metrics.corrections.length})<ChevronDown size={15}/></summary>
        {metrics.corrections.map(e => <button key={e.id + "-" + e.revision} onClick={() => inspect(e.id)}>
          {e.id} · {statuses[e.kind]} · {correctionReasons[e.reason]}<ArrowUpRight size={15}/>
        </button>)}
      </details> : <p className="mt-2">Edits, rejections, reroutes and flags will appear here.</p>}
    </section>
  </div>;
}

function different(a: Limits, b: Limits) {
  return a.scheduledVisits !== b.scheduledVisits || a.freshnessMinutes !== b.freshnessMinutes
    || a.contactThreshold !== b.contactThreshold;
}

function Simulator({ inbox, inspect, preview }: Pick<Props, "inbox" | "inspect" | "preview">) {
  const { simulation, limits, setLimits, saving, error, savePreview } = preview;
  const original = previewPolicy(inbox, baselineLimits);
  const result = previewPolicy(inbox, limits);
  const dirty = different(limits, simulation);
  const saved = different(simulation, baselineLimits);
  const extra = result.escalations.filter(r => !r.mail.candidate);
  const urgent = inbox.filter(m => inQueue(m, "urgent")).length;
  const newlyStale = result.candidates.filter(r => r.stale && r.age <= baselineLimits.freshnessMinutes);
  const comparison = [
    ["Visit candidates", original.candidates.length, result.candidates.length],
    ["Distinct tickets", original.tickets, result.tickets],
    ["Over age limit", original.stale, result.stale],
    ["Related contacts", original.related, result.related],
    ["Urgent across inbox", urgent, urgent + result.escalations.length],
    ["Eligible for auto-reply", original.eligible, result.eligible],
  ] as const;
  function reset() {
    if (saved) void savePreview(baselineLimits);
    else setLimits(simulation);
  }
  return <section className="ops-panel ops-preview">
    <div className="ops-title">
      <h2><SlidersHorizontal size={17}/>Policy preview</h2>
      <span role="status">{saving ? "Saving…" : dirty ? "Unsaved changes" :
        simulation.version ? "Saved · Revision " + simulation.version : "Baseline · " + policyVersion}</span>
    </div>
    <p>Try stricter checks against the full inbox. Saved previews are private and leave all decisions and reviews intact.</p>
    <div className="ops-compare">
      <fieldset disabled={saving}>
        <legend className="sr-only">Preview limits</legend>
        <label>Future visits
          <select value={String(limits.scheduledVisits)} onChange={e => setLimits({ ...limits, scheduledVisits: e.target.value === "true" })}>
            <option value="true">Include in pilot</option><option value="false">Exclude all</option>
          </select>
        </label>
        <label>Maximum record age
          <select disabled={!limits.scheduledVisits} value={limits.freshnessMinutes}
            onChange={e => setLimits({ ...limits, freshnessMinutes: Number(e.target.value) })}>
            {[...new Set([120, 90, 60, 30, 15, limits.freshnessMinutes])].map(n => <option key={n} value={n}>{n} min</option>)}
          </select>
        </label>
        <label>Escalate on
          <select value={limits.contactThreshold} onChange={e => setLimits({ ...limits, contactThreshold: Number(e.target.value) })}>
            <option value="3">Third contact</option><option value="2">Second contact</option>
          </select>
        </label>
        <div className="flex flex-wrap gap-2 mt-4">
          <Button disabled={saving || !dirty} onClick={() => savePreview(limits)}>Save preview</Button>
          <Button variant="ghost" disabled={saving || (!dirty && !saved)} onClick={reset}><RotateCcw size={14}/>Reset preview</Button>
        </div>
        {error && <p role="alert">{error}</p>}
      </fieldset>
      <div aria-live="polite" aria-atomic="true">
        <table aria-label="Policy comparison">
          <thead><tr><th>Measure</th><th>Baseline</th><th>Preview</th></tr></thead>
          <tbody>{comparison.map(([name, before, after]) => <tr key={name}>
            <th scope="row">{name}</th><td>{before}</td><td className={before !== after ? "changed" : ""}>{after}</td>
          </tr>)}</tbody>
        </table>
        <p>Age and contact counts can overlap within visit candidates.</p>
        {newlyStale.length > 0 && <p className="mt-1">{newlyStale.length} more over the age limit among remaining candidates.</p>}
      </div>
    </div>
    <div className="ops-lock"><LockKeyhole size={16}/>
      <span>Sending disabled. The export cannot verify sender identity, ticket ownership, thread history or live service details.</span>
    </div>
    <details>
      <summary>Inspect visit candidates and new escalations ({result.visits.length + extra.length})<ChevronDown size={16}/></summary>
      {[...result.visits, ...extra].map(({ mail, age, escalate, stale, related, included }) => {
        const reason = escalate ? "New urgent review" : !included ? "Excluded" :
          [stale && "Over age limit", related && "Related contact"].filter(Boolean).join(" · ") || "Verification needed";
        return <button key={mail.id} className="ops-case" onClick={() => inspect(mail.id)}>
          <b>{mail.id}</b><span>{mail.reference}</span><span>{Number.isFinite(age) ? Math.ceil(age) + " min" : "Unknown age"}</span>
          <span>{reason}</span><ArrowUpRight size={15}/>
        </button>;
      })}
    </details>
  </section>;
}

function Capacity({ inbox }: Pick<Props, "inbox">) {
  const [minutes, setMinutes] = useState(2);
  const count = inbox.filter(m => inQueue(m, "drafts")).length;
  const weekly = 1800 * count / inbox.length;
  return <section className="ops-panel ops-capacity">
    <div>
      <h2><Timer size={17}/>Weekly capacity <span>Estimate</span></h2>
      <p>At 1,800 messages a week, the same mix ({count} of {inbox.length}) would yield about {Math.round(weekly)} routine drafts.</p>
      <label>Minutes saved per draft
        <select value={minutes} onChange={e => setMinutes(Number(e.target.value))}>
          {[1, 2, 3].map(n => <option key={n} value={n}>{n} min</option>)}
        </select>
      </label>
    </div>
    <div><strong>{Number((weekly * minutes / 60).toFixed(1))} hours</strong>
      <p>Potential weekly savings before corrections and monitoring.</p></div>
  </section>;
}

export function Operations(props: Props) {
  return <section className="operations" aria-label="Operations">
    <header>{props.menu}<h1>Operations</h1>
      <Button variant="ghost" onClick={props.back}><ArrowLeft size={15}/>Back to inbox</Button>
    </header>
    <div className="ops-body">
      <div className="ops-intro">
        <h2>Daily overview</h2><span>{calendar(props.inbox[0].received)} · IST</span>
        <span><CircleCheck size={15}/>Review only</span>
      </div>
      <Overview {...props}/>
      <Simulator {...props}/>
      <Capacity {...props}/>
    </div>
  </section>;
}
