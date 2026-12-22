import { useState } from "react";
import {
  ArrowUpRight, ChartNoAxesCombined, ChevronDown, ChevronUp, CircleEllipsis, ClipboardList,
  FilePenLine, Inbox, Keyboard, PanelLeft, ShieldCheck, Siren, X,
} from "lucide-react";
import { Dialog } from "radix-ui";
import { Button } from "@/components/ui/button";
import type { Mail } from "@/server/db/inbox";
import { inQueue, queues, teams, type Queue } from "./queue";
import { ResetDemo } from "./review-controls";

const icons = {
  all: Inbox, urgent: Siren, drafts: FilePenLine, actions: ClipboardList,
  referrals: ArrowUpRight, other: CircleEllipsis,
};
const colors = {
  SUPPORT: "#7965df", DISPATCH: "#478de4", ESCALATIONS: "#e2795a", SAFETY: "#df5363",
  FIELD_OPS: "#c88d29", REFUNDS: "#36a18b", WARRANTY: "#b66db4",
  INSTALLATION: "#529195", FINANCE: "#7786a0", NONE: "#939393",
};

export function Navigation({ inbox, queue, team, choose, close, reset, operations, showOperations }: {
  operations: boolean; showOperations: () => void;
  inbox: Mail[]; queue: Queue; team: string;
  reset: () => Promise<void>;
  choose: (queue: Queue, team: string) => void; close: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const owners = (Object.keys(teams) as Mail["owner"][])
    .filter((owner) => owner !== "NONE" && inbox.some((m) => m.owner === owner));
  const showAll = expanded || owners.slice(5).some((o) => o === team);
  return (
    <div className="navigation">
      <div className="brand">
        <svg aria-hidden="true" width="32" height="32" viewBox="0 0 32 32" fill="none">
          <rect width="32" height="32" rx="9" fill="#5847D9" />
          <path fill="#fff" d="M8 7h5.3v18H8zM14 15l6.8-8H27l-8 9.3L14 21z" />
          <path fill="#C8BEFF" d="M14 21l4.5-5.2L26.8 25h-6.6l-4-4.8-2.2 2.4z" />
        </svg>
        <span>Kelvin</span>
        <Button className="ml-auto" variant="ghost" size="icon" onClick={close} aria-label="Close sidebar" title="Close sidebar">
          <PanelLeft size={17}/>
        </Button>
      </div>
      <nav aria-label="Inbox views" className="min-h-0 flex-1 overflow-y-auto">
        <button aria-pressed={operations} onClick={showOperations}><ChartNoAxesCombined size={17}/>Operations</button>
        <h2>Queues</h2>
        {(Object.keys(queues) as Queue[]).map((key) => {
          const Icon = icons[key];
          return <button key={key} aria-pressed={!operations && !team && queue === key} onClick={() => choose(key, "")}>
            <Icon size={17} />{queues[key]}
            <span>{inbox.filter((m) => inQueue(m, key)).length}</span>
          </button>;
        })}
        <h2>Teams</h2>
        {owners.slice(0, showAll ? undefined : 5).map((owner) =>
          <button key={owner} aria-pressed={!operations && owner === team} onClick={() => choose("all", owner)}>
            <i style={{ background: colors[owner] }} />{teams[owner]}
            <span>{inbox.filter((m) => m.owner === owner).length}</span>
          </button>)}
        {owners.length > 5 && !owners.slice(5).some((owner) => owner === team) &&
          <button className="more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? <ChevronUp size={16}/> : <ChevronDown size={16}/>}
            {expanded ? "Show fewer" : "Show " + (owners.length - 5) + " more"}
          </button>}
      </nav>
      <div className="sidebar-foot">
        <ResetDemo reset={reset}/>
        <Dialog.Root>
          <Dialog.Trigger className="shortcut"><Keyboard size={17}/>Keyboard shortcuts</Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="overlay" />
            <Dialog.Content className="shortcuts">
              <Dialog.Title className="text-lg font-semibold">Keyboard shortcuts</Dialog.Title>
              <Dialog.Description className="mt-1 mb-4 text-sm text-muted">Navigate the review queue.</Dialog.Description>
              <Dialog.Close asChild><Button size="icon" variant="ghost" className="absolute top-4 right-4" aria-label="Close shortcuts"><X size={17}/></Button></Dialog.Close>
              {[["Search messages", "/"], ["Previous message", "↑"], ["Next message", "↓"],
                ["Open selected message", "Enter"], ["Clear search or go back", "Esc"]].map(([text, key]) =>
                  <div className="flex items-center justify-between py-2" key={key}>{text}<kbd>{key}</kbd></div>)}
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
        <div className="mode"><ShieldCheck size={21}/><div>
          <strong>Review mode</strong>
          <p>Sending disabled</p>
          <p>{inbox.filter((m) => m.eligible).length} of {inbox.length} eligible</p>
        </div></div>
      </div>
    </div>
  );
}
