import { useState, type ReactNode } from "react";
import { ArrowRightLeft, Check, ChevronDown, History, LockKeyhole, Pencil, RotateCcw, X } from "lucide-react";
import { Dialog } from "radix-ui";
import {
  closings, composeReply, correctionReasons, destinations, greetings, statuses,
  type EventKind, type ReviewedMail,
} from "@/core/review";
import { Button } from "@/components/ui/button";
import type { Change } from "@/server/db/reviews";
import { actions } from "./explanations";
import { calendar, clock, label, teams } from "./queue";
import type { Save } from "./use-reviews";

function Confirm({ trigger, title, description, children, submit, confirm, disabled }: {
  trigger: ReactNode; title: string; description: string; children?: ReactNode;
  submit: () => Promise<void>; confirm: string; disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function commit() {
    if (saving || disabled) return;
    setError("");
    setSaving(true);
    try {
      await submit();
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error && e.message && !(e instanceof TypeError || e instanceof SyntaxError)
        ? e.message : "Save unconfirmed. Check your connection and retry.");
    } finally {
      setSaving(false);
    }
  }
  return <Dialog.Root open={open} onOpenChange={value => {
    if (!saving) { setError(""); setOpen(value); }
  }}>
    <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="overlay"/>
      <Dialog.Content className="shortcuts review-modal">
        <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
        <Dialog.Description className="mt-2 text-sm text-muted">{description}</Dialog.Description>
        <form onSubmit={e => { e.preventDefault(); void commit(); }}>
          <fieldset disabled={saving}>{children}</fieldset>
          {error && <div role="alert" className="mt-4 text-sm text-red-800">{error}{" "}
            <button type="button" className="underline" onClick={() => location.reload()}>Reload</button>
          </div>}
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <Dialog.Close asChild><Button disabled={saving} variant="outline">Cancel</Button></Dialog.Close>
            <Button type="submit" disabled={disabled || saving}>{saving ? "Saving…" : confirm}</Button>
          </div>
        </form>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

export function ResetDemo({ reset }: { reset: () => Promise<void> }) {
  return <Confirm title="Reset my demo?" confirm="Reset my demo" submit={reset}
    description="This permanently removes this browser’s demo reviews, task changes, policy preview and audit history across all tabs. The original inbox and other visitors’ reviews stay intact."
    trigger={<button className="shortcut"><RotateCcw size={16}/>Reset my demo</button>}/>;
}

const titles = {
  approved: "Approve draft", edited_approved: "Edit draft", rejected: "Reject draft",
  rerouted: "Reroute", flagged: "Flag correction", in_progress: "Record handoff", reviewed: "Mark reviewed",
};

type Props = { mail: ReviewedMail; save: Save };
function ReviewButton({ mail, save, kind, task }: Props & { kind: EventKind; task?: string }) {
  const [reason, setReason] = useState<keyof typeof correctionReasons | "">("");
  const [owner, setOwner] = useState<(typeof destinations)[number] | "">("");
  const [greeting, setGreeting] = useState<typeof greetings[number]>("");
  const [closing, setClosing] = useState<typeof closings[number]>("");
  const edit = kind === "edited_approved";
  const reroute = kind === "rerouted";
  const needsReason = edit || reroute || kind === "flagged" || kind === "rejected";
  const title = kind === "in_progress" && mail.owner === "NONE" ? "Start review" : titles[kind];
  const confirm = edit ? "Approve edit" : title;
  const icon = { approved: Check, edited_approved: Pencil, rerouted: ArrowRightLeft, rejected: X };
  const Icon = icon[kind as keyof typeof icon];
  const primary = kind === "approved" || !!task;
  async function submit() {
    let change: Change;
    if (kind === "approved") change = { kind };
    else if (kind === "in_progress" || kind === "reviewed") change = { kind, task: task! };
    else {
      if (!reason) throw new Error("Choose a reason.");
      if (kind === "edited_approved") change = { kind, reason, greeting, closing };
      else if (kind === "rerouted") {
        if (!owner) throw new Error("Choose a team.");
        change = { kind, reason, owner };
      } else change = { kind, reason };
    }
    return save(mail, change);
  }
  const canGreet = !mail.draft?.startsWith("Namaste,");
  return <Confirm title={title + " · " + mail.id} submit={submit} confirm={confirm}
    disabled={(needsReason && !reason) || (reroute && !owner) || (edit && !greeting && !closing)}
    description={task ? "This records your review only. No team is contacted and no service ticket is updated."
      : kind === "flagged" ? "Record a concern for follow-up. The specialist assignment and priority stay in place."
      : reroute ? "Assign a manual review to a different team in this demo. This supersedes any draft approval."
      : "This decision stays in your demo. No email will be sent."}
    trigger={<Button variant={primary ? "default" : "outline"}>{Icon && <Icon size={15}/>}
      {edit ? "Edit" : kind === "rejected" ? "Reject" : title}</Button>}>
    {task && <p className="review-preview">{teams[mail.owner]} · {actions[task] ?? label(task)}</p>}
    {reroute && <label>New team
      <select required value={owner} onChange={e => setOwner(e.target.value as typeof owner)}>
        <option value="">Choose a team</option>
        {destinations.filter(t => t !== mail.owner).map(t => <option key={t} value={t}>{teams[t]}</option>)}
      </select>
    </label>}
    {edit && <>
      <div className="flex flex-wrap gap-3">
        {canGreet && <label>Greeting<select value={greeting} onChange={e => setGreeting(e.target.value as typeof greeting)}>
          {greetings.map(g => <option key={g} value={g}>{g || "No greeting"}</option>)}
        </select></label>}
        <label>Closing<select value={closing} onChange={e => setClosing(e.target.value as typeof closing)}>
          {closings.map(c => <option key={c} value={c}>{c || "No closing"}</option>)}
        </select></label>
      </div>
      <p className="mt-3 flex items-center gap-2 text-xs text-muted"><LockKeyhole size={13}/>Ticket facts and service wording are locked.</p>
    </>}
    {["edited_approved", "approved", "rejected"].includes(kind) &&
      <p className="review-preview">{composeReply(mail.draft!, greeting, closing)}</p>}
    {needsReason && <label>Correction reason
      <select required value={reason} onChange={e => setReason(e.target.value as typeof reason)}>
        <option value="">Choose a reason</option>
        {Object.entries(correctionReasons).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    </label>}
  </Confirm>;
}

export function ReviewControls({ mail, save }: Props) {
  const { review, events } = mail;
  const props = { mail, save };
  return <section className="reviews" id="review-actions" tabIndex={-1} aria-label="Review actions">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3><History size={17}/>Your review</h3>
      <span className="review-status" role="status">{statuses[review.status]}</span>
    </div>
    {review.stale && <p className="hold">Evidence changed. The previous approval is no longer valid.</p>}
    {review.pendingDraft && review.hold && <p className="hold">Approval blocked. {review.hold}</p>}
    {review.tasks.map(task => <div key={task.type} className="review-task">
      <div><strong>{actions[task.type] ?? label(task.type)}</strong>
        <p>{teams[mail.owner]} · {label(task.state)}</p></div>
      {task.state !== "reviewed" && <ReviewButton {...props} task={task.type}
        kind={task.state === "pending" ? "in_progress" : "reviewed"}/>}
    </div>)}
    <div className="review-buttons">
      {review.canApprove && <>
        <ReviewButton {...props} kind="approved"/>
        <ReviewButton {...props} kind="edited_approved"/>
      </>}
      {review.pendingDraft && <ReviewButton {...props} kind="rejected"/>}
      {!review.protectedRoute && <ReviewButton {...props} kind="rerouted"/>}
      {review.canFlag && <ReviewButton {...props} kind="flagged"/>}
    </div>
    <p className="mt-3 text-xs text-muted">Demo only · No emails, handoffs or service updates are sent.</p>
    {events.length > 0 && <details className="audit">
      <summary><History size={16}/>Audit history ({events.length})<ChevronDown size={16}/></summary>
      <ol>{events.toReversed().map(event => <li key={event.revision}>
        <strong>#{event.revision} · {statuses[event.kind]}</strong>
        {event.task && <p>{actions[event.task] ?? label(event.task)}</p>}
        <p>{event.previousOwner !== event.owner && teams[event.previousOwner] + " → "}{teams[event.owner]}
          {event.reason && " · " + correctionReasons[event.reason]}</p>
        {event.editedText && <p className="whitespace-pre-wrap">{event.editedText}</p>}
        <small>You · {calendar(new Date(event.at))}, {clock(new Date(event.at))} IST · {event.policy}</small>
      </li>)}</ol>
    </details>}
  </section>;
}
