import { z } from "zod";
import type { Analysis, Evidence, Intent, Signal } from "./analyse";
import type { InboxMessage } from "./ingest";
import { redact } from "./redact";

const intents = [
  "STATUS", "ARRIVAL", "REFUND", "CANCEL", "DOCUMENTS", "INSTALL",
  "COMPLAINT", "SAFETY", "SUPPLIER", "SALES", "UNKNOWN",
] as const satisfies readonly Intent[];
const signals = [
  "SAFETY", "CONDUCT", "LEGAL_THREAT", "SENSITIVE_DOCUMENT",
  "REPEAT_FAILURE", "REPORTED_WAIT", "FRUSTRATION",
] as const satisfies readonly Signal[];

// Keep the provider schema simple. Enforce lengths and cross-field constraints locally.
export const semanticShape = z.strictObject({
  intents: z.array(z.enum(intents)),
  language: z.enum(["ENGLISH", "HINGLISH", "UNKNOWN"]),
  signals: z.array(z.enum(signals)),
  evidence: z.array(z.strictObject({
    for: z.enum([...intents, ...signals.filter(key => key !== "SAFETY")]),
    quote: z.string(),
  })),
  ambiguous: z.boolean(),
});
const bounded = semanticShape.extend({
  intents: semanticShape.shape.intents.min(1).max(6),
  signals: semanticShape.shape.signals.max(7),
  evidence: semanticShape.shape.evidence.max(13),
});

export const semanticVersion = "semantic-v1";
export function prepareInput(message: InboxMessage, local: Analysis) {
  if (local.analysisOutcome === "restricted" || message.redactionTypes.includes("AADHAAR")) return null;
  const hide = (text: string) => redact(text).masked.replace(/\b(?:sr|kh)[ -]*\d[\w-]*/gi, "[REFERENCE]");
  const subject = hide(message.maskedSubject);
  const body = hide(message.maskedBody);
  if (subject.length + body.length > 2000) return null;
  return { subject, body, languageHint: local.language, version: semanticVersion };
}

export type SemanticInput = NonNullable<ReturnType<typeof prepareInput>>;

export function validateFindings(raw: unknown, input: SemanticInput) {
  const parsed = bounded.safeParse(raw);
  if (!parsed.success) return null;
  const result = parsed.data;
  if (new Set(result.intents).size !== result.intents.length ||
      new Set(result.signals).size !== result.signals.length ||
      (result.intents.includes("UNKNOWN") && result.intents.length > 1)) return null;
  const missing = new Set([...result.intents, ...result.signals]);
  for (const { for: label, quote } of result.evidence) {
    if (!missing.delete(label) || !quote.trim() || quote.length > 120 ||
      (!input.subject.includes(quote) && !input.body.includes(quote))) return null;
  }
  return missing.size ? null : result;
}

export type Findings = NonNullable<ReturnType<typeof validateFindings>>;

export function combine(local: Analysis, findings: Findings, timestamp: string): Analysis {
  const risks = new Set<Signal>([...local.risks, ...findings.signals]);
  const detected = new Set<Intent>([...local.intents, ...findings.intents]);
  if (detected.has("SAFETY")) risks.add("SAFETY");
  if (risks.has("SAFETY")) detected.add("SAFETY");
  if (risks.has("CONDUCT") || risks.has("REPEAT_FAILURE") || risks.has("LEGAL_THREAT")) detected.add("COMPLAINT");

  // Arrival and visit status can describe the same enquiry. Any other change
  // of intent, including resolving UNKNOWN, gets a human check.
  const groups = (items: Intent[]) => new Set(items.map(i => i === "ARRIVAL" ? "STATUS" : i));
  const a = groups(local.intents);
  const b = groups(findings.intents);
  const needsReview = findings.ambiguous || b.has("UNKNOWN") ||
    a.size !== b.size || [...a].some(key => !b.has(key));
  const evidence = findings.evidence.map(({ for: label, quote }): Evidence => ({
    source: "message", field: "semantic." + label, value: quote, timestamp,
  }));
  return {
    ...local, intents: [...detected], risks: [...risks], needsReview,
    evidence: [...local.evidence, ...evidence], analysisOutcome: "success",
  };
}
