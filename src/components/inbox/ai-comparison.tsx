import { ChevronDown, GitCompareArrows, ShieldCheck } from "lucide-react";
import type { Insight } from "@/server/ai/insights";
import { actions } from "./explanations";
import { label, teams } from "./queue";

function tags(values: string[]) {
  return values.map(label).join(" · ") || "None";
}

export function AiComparison({ insight }: { insight: Insight }) {
  const { restricted, findings, intents, risks, changed, review } = insight;
  if (!findings) return (
    <div className="flex items-center gap-2 border-t border-line px-5 py-3 text-xs text-muted">
      <ShieldCheck size={16}/>
      {restricted ? "Protected message · Kept local" : "No validated AI result · Local rules applied"}
    </div>
  );
  const retained = risks.filter(r => !findings.signals.some(s => s === r));
  const added = findings.signals.filter(s => !risks.includes(s));
  const different = intents.length !== findings.intents.length || intents.some(i => !findings.intents.includes(i));
  const summary = changed ? "Decision differs" : review || findings.ambiguous ? "Needs review" :
    retained.length || added.length ? "Risk differs" : different ? "Intent differs" : "Agreement";
  return (
    <details>
      <summary>
        <GitCompareArrows size={16}/>AI comparison
        <span className={summary === "Agreement" ? "text-xs text-muted" :
          "rounded bg-selected px-2 py-0.5 text-xs text-accent"}>{summary}</span>
        <ChevronDown size={16}/>
      </summary>
      <div className="explanation">
        <div className="mb-3 grid gap-2 sm:grid-cols-2">
          {[
            { name: "Local rules", intents, risks },
            { name: "GPT-6 Luna", intents: findings.intents, risks: findings.signals },
          ].map(group => <div className="rounded-lg bg-[#f7f7fa] px-3 py-2" key={group.name}>
            <strong className="text-ink">{group.name}</strong>
            <p>{tags(group.intents)}</p>
            <p className="text-xs">Risks · {tags(group.risks)}</p>
          </div>)}
        </div>
        {!!retained.length && <p>Rules retained a risk the model missed · {tags(retained)}</p>}
        {!!added.length && <p>Additional model signals · {tags(added)}</p>}
        {findings.ambiguous && <p>The model flagged an unclear request.</p>}
        {findings.evidence.map(e => <p key={e.for}>{label(e.for)} · <q>{e.quote}</q></p>)}
        <p className="mt-2 font-medium text-ink">{changed
          ? "Suggested change · " + insight.priority + " · " + teams[insight.owner] + " · " +
            (actions[insight.action] ?? label(insight.action))
          : "Original decision unchanged"}</p>
        <p className="text-xs text-muted">Saved comparison only. Your queue and reviews still use local rules.</p>
      </div>
    </details>
  );
}
