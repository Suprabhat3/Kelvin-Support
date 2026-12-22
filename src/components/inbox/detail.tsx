import {
  ArrowLeft, ChevronDown, ChevronRight, ChevronUp, CircleCheck, ClipboardList,
  FileSearch, FileText, History, Inbox, LockKeyhole, MailOpen, ShieldAlert,
  Ticket, TriangleAlert, UsersRound, Waypoints,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Mail } from "@/server/db/inbox";
import type { Insight } from "@/server/ai/insights";
import { AiComparison } from "./ai-comparison";
import { calendar, clock, label, priorities, relatedMail, routes, teams } from "./queue";
import { actions, blockers, reasons } from "./explanations";
import { statuses, type ReviewedMail } from "@/core/review";
import { ReviewControls } from "./review-controls";
import type { Save } from "./use-reviews";

function TicketDetails({ mail }: { mail: Mail }) {
  const { ticket, reference } = mail;
  if (!ticket) {
    const state = mail.evidence.find((e) => e.field === "referenceState")?.value;
    const explanation: Record<string, string> = {
      none: "No reference provided", order: "Order reference only", malformed: "Incomplete reference",
      missing: "Not found in export", ambiguous: "Multiple references", future_snapshot: "No earlier record",
    };
    return <div className="no-ticket">
      <Ticket size={17}/><span>Service ticket</span>
      <span>{reference && reference + " · "}{explanation[state ?? ""] ?? "No match"}</span>
    </div>;
  }
  const age = Math.floor((mail.received.getTime() - ticket.exported.getTime()) / 60_000);
  return <section className="ticket">
    <h3><Ticket size={18}/>Service ticket <span>{ticket.reference}</span></h3>
    <dl>
      <div><dt>Product</dt><dd>{ticket.product}</dd></div>
      <div><dt>Status</dt><dd>{label(ticket.status)}</dd></div>
      <div><dt>Visit</dt><dd>{ticket.visit ? calendar(new Date(ticket.visit)) : "Unscheduled"} {ticket.slot && " · " + ticket.slot.replace("-", "–") + " IST"}</dd></div>
    </dl>
    <p>Exported {calendar(ticket.exported)}, {clock(ticket.exported)} IST · {Math.floor(age / 60)}h {age % 60}m old at receipt</p>
  </section>;
}

function Decision({ mail, insight }: { mail: ReviewedMail; insight?: Insight }) {
  const danger = mail.priority === "P0";
  const Icon = danger ? TriangleAlert : mail.route === "HUMAN" ? ShieldAlert :
    mail.route === "READY" ? CircleCheck : ClipboardList;
  const snippets = mail.evidence.filter((e) => e.source === "message");
  return (
    <section className="decision">
      <h3><Waypoints size={18}/>Review decision</h3>
      <div className="decision-box">
        <div className="recommendation" data-priority={mail.priority}>
          <Icon size={20}/>
          <div className="flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4>{actions[mail.action] ?? label(mail.action)}</h4>
              <span className="priority" data-priority={mail.priority}>{mail.priority} · {priorities[mail.priority]}</span>
            </div>
            <p>{reasons[mail.reasons[0]] ?? label(mail.reasons[0])}</p>
            {mail.actions.slice(1).map((a) => <p key={a}>Also required · {actions[a] ?? label(a)}</p>)}
          </div>
        </div>
        <dl className="assignment">
          <div><dt><UsersRound size={15}/>Team</dt><dd>
            {mail.review.decision?.kind === "rerouted" && teams[mail.events[0].previousOwner] + " → "}
            {teams[mail.owner]}</dd></div>
          <div><dt><Waypoints size={15}/>Original route</dt><dd>{routes[mail.route]}</dd></div>
        </dl>
        <details>
          <summary><FileSearch size={16}/>Decision evidence<ChevronDown size={16}/></summary>
          <div className="explanation">
            <p>{mail.reasons.map(label).join(" · ")}</p>
            {snippets.map((e, i) => <p key={i}>{label(e.field)} · <q>{e.value}</q></p>)}
          </div>
        </details>
        {insight && <AiComparison insight={insight}/>}
      </div>
    </section>
  );
}

export function Detail({ mail, insight, inbox, rows, index, select, back, save }: {
  insight?: Insight;
  mail: ReviewedMail; inbox: Mail[]; rows: Mail[]; index: number; save: Save;
  select: (id: string) => void; back: () => void;
}) {
  const related = relatedMail(inbox, mail);
  const draft = mail.mode !== "HUMAN_ONLY" && mail.mode !== "SUPPRESS" && mail.draft;
  const edited = mail.review.decision?.editedText;
  return (
    <article className="detail" aria-label="Selected message">
      <header className="toolbar">
        <Button id="back-to-list" variant="ghost" size="icon" onClick={back} aria-label="Back to messages"><ArrowLeft size={18}/></Button>
        <span className="crumb"><Inbox size={16}/>Inbox<ChevronRight size={14}/></span><span aria-live="polite">Message {mail.id}</span>
        <div className="ml-auto flex items-center gap-1">
          <button className="jump-review" onClick={() => {
            const target = document.getElementById("review-actions");
            target?.scrollIntoView({ block: "start" });
            target?.focus({ preventScroll: true });
          }}>
            {mail.events.length ? statuses[mail.review.status] : "Review"}<ChevronDown size={14}/>
          </button>
          <span className="mr-2">{index + 1} of {rows.length}</span>
          <Button variant="outline" size="icon" disabled={!index} aria-label="Previous message" title="Previous message (↑)" onClick={() => select(rows[index - 1].id)}><ChevronUp size={16}/></Button>
          <Button variant="outline" size="icon" disabled={index === rows.length - 1} aria-label="Next message" title="Next message (↓)" onClick={() => select(rows[index + 1].id)}><ChevronDown size={16}/></Button>
        </div>
      </header>
      <div className="detail-scroll" key={mail.id}>
        <div className="content">
          <h2>{mail.subject || "(No subject)"}</h2>
          <div className="sender">
            <MailOpen size={16}/>Incoming email<span>·</span>
            <time>{calendar(mail.received)}, {clock(mail.received)} IST</time>
            {!!mail.redactions.length && <span>· Personal details masked</span>}
          </div>
          <p className="body-text">{mail.body}</p>
          <TicketDetails mail={mail}/>
          {related.length > 1 && <section className="history">
            <h3><History size={17}/>Related messages</h3>
            <p>Same ticket reference · Sender identity unverified</p>
            {related.map((m) =>
              <button key={m.id} aria-current={m === mail} onClick={() => select(m.id)}>
                <time>{clock(m.received)}</time><span>{m.id}</span>
                <strong>{routes[m.route]}</strong><ChevronRight size={14}/>
              </button>)}
            {mail.newer && <p className="warning">Newer messages on this ticket need review before you use this decision.</p>}
          </section>}
          <Decision mail={mail} insight={insight}/>
          {draft && <section className="draft">
            <h3><FileText size={18}/>{edited ? "Edited reply" : "Suggested reply"}</h3>
            <div><p>{edited ?? draft}</p>
              <span>{mail.mode === "DRAFT_REQUIRES_ACTION" ? "Operational check required" :
                mail.review.decision ? "Review recorded" : "Draft for review"} · Sending disabled</span>
              {edited && <details className="mt-3">
                <summary>Original draft<ChevronDown size={15}/></summary><p>{draft}</p>
              </details>}
            </div>
          </section>}
          <ReviewControls mail={mail} save={save}/>
          <details className="blocked">
            <summary>
              <LockKeyhole size={17}/>
              <div className="flex-1">
                <strong>{mail.eligible ? "Sending disabled" : "Auto-reply blocked"}</strong>
                <p>{draft ? "Review the delivery checks before using this draft." :
                  mail.mode === "SUPPRESS" ? "No reply recommended." : "No draft generated. Human review required."}</p>
              </div>
              <ChevronDown size={16}/>
            </summary>
            <div className="explanation">
              {mail.candidate && <p>Future visit candidate for the pilot.</p>}
              <ul>{mail.blockers.map((b) => <li key={b}>{blockers[b] ?? label(b)}</li>)}</ul>
            </div>
          </details>
        </div>
      </div>
    </article>
  );
}
