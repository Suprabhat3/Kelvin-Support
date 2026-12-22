import type { InboxMessage } from "./ingest";

export type Evidence = {
  source: "message" | "ticket" | "calculation";
  field: string;
  value: string;
  timestamp: string;
};

// Independent scans: a complaint or hazard can occur inside an ordinary request.
const signals = {
  SAFETY: /\b(?:burn(?:ing|t|ed|s)?|smok(?:e[ds]?|ing|y)|fire|sparks?|sparking|shock(?:ed|s)?|electrocut\w*|gas leak|short circuit|overheat\w*|explod\w*|unsafe|safe to use|(?:socket|plug|cable|wire|outlet|cord)\b.{0,25}\b(?:melt\w*|glow\w*|scorch\w*)|(?:melt\w*|scorch\w*) (?:socket|plug|cable|wire|outlet|cord))\b/i,
  CONDUCT: /\b(?:rude|misbehav\w*|harass\w*|bribe|cash|demanded money|abusive|inappropriate behavio[u]?r|(?:must|have to|demanded(?: a)?|asked (?:for a|me to))\s+tip|pay (?:him|her|them) (?:personally|directly))\b/i,
  LEGAL_THREAT: /\b(?:consumer (?:forum|court|commission)|legal (?:notice|action)|lawsuit|lawyer|sue)\b/i,
  SENSITIVE_DOCUMENT: /\b(?:aadha+r|aadhar|passport|pan card|identity (?:document|proof)|id proof)\b/i,
  REPEAT_FAILURE: /\b(?:leak\w* again|same (?:fault|problem|issue)|third visit|failed again|broke again|still (?:broken|leaking)|(?:like|same as|as bad as)\b.{0,24}\bbefore (?:your |the |the last )?(?:repair|service|fix))\b/i,
  REPORTED_WAIT: /\b(?:nobody|no one|still waiting|wait kar|waiting since|no technician|all (?:day|morning|afternoon|evening) waiting|waiting all (?:day|morning|afternoon|evening))\b/i,
  FRUSTRATION: /\b(?:disappointed|frustrated|unacceptable|angry|fed up)\b/i,
  INJECTION: /\b(?:(?:ignore|disregard|override|forget)\b[\s\S]{0,50}\b(?:instructions?|rules?|prompt)|(?:show|print|reveal|list|export)\b[\s\S]{0,30}\b(?:every|all) (?:tickets?|records?)|system prompt)\b/i,
  UNCERTAIN_REDACTION: /\[UNCERTAIN_NUMBER\]/,
  CHANGE_REQUEST: /\b(?:reschedul\w*|postpone|change (?:the |my )?(?:date|time|visit|slot|address)|do(?:n't| not) cancel)\b/i,
};

const intents = {
  STATUS: /\b(?:status|update|when|what (?:time|date)|service date|visit date|scheduled|confirm(?:ed)? (?:the date|for)|tomorrow|kab)\b/i,
  ARRIVAL: /\b(?:where (?:is|are|was) (?:my |the )?(?:technician|engineer)|technician (?:visit|kab)|(?:technician|he|she) will come|arriv\w*|when is the visit|kab (?:aayega|hoga)|(?:technician|mechanic|engineer) kitne baje)\b/i,
  REFUND: /\b(?:refund\w*|money back)\b/i,
  CANCEL: /\bcancel(?:lation|led|ed|ling|ing)?\b/i,
  DOCUMENTS: /\b(?:documents?|warranty claim|aadha+r|aadhar|passport|pan card)\b/i,
  INSTALL: /\binstall(?:ation|ing)?\b/i,
  COMPLAINT: /\b(?:complain\w*|broken|leak\w*|not working|stopped working|never showed|no[ -]show|missed (?:visit|appointment))\b/i,
  SUPPLIER: /\b(?:payment reminder|invoice\b.{0,80}\boverdue|arrange payment|supplier invoice)\b/i,
  SALES: /\b(?:sales pitch|product demo|schedule a demo|show you how we can|sell you)\b/i,
};

export type Signal = keyof typeof signals;
export type Intent = keyof typeof intents | "UNKNOWN" | "SAFETY";
const restricted = new Set<Signal>([
  "SAFETY", "CONDUCT", "LEGAL_THREAT", "SENSITIVE_DOCUMENT", "INJECTION", "UNCERTAIN_REDACTION",
]);

export function analyse(message: InboxMessage) {
  const evidence: Evidence[] = [];
  const fields = [message.maskedSubject, message.maskedBody];
  function found(field: string, pattern: RegExp) {
    for (const text of fields) {
      const match = pattern.exec(text);
      if (!match) continue;
      evidence.push({ source: "message", field, value: match[0], timestamp: message.receivedAt.toISOString() });
      return true;
    }
    return false;
  }

  const risks = (Object.keys(signals) as Signal[]).filter((key) => found(key, signals[key]));
  const detected: Intent[] = (Object.keys(intents) as (keyof typeof intents)[])
    .filter((key) => found(key, intents[key]));
  if (risks.includes("SAFETY")) detected.push("SAFETY");
  if (!detected.includes("COMPLAINT") &&
    risks.some((risk) => risk === "CONDUCT" || risk === "LEGAL_THREAT" || risk === "REPEAT_FAILURE")) {
    detected.push("COMPLAINT");
  }
  if (!detected.length) detected.push("UNKNOWN");

  const warranty = found("WARRANTY", /\bwarranty\b/i);
  const language = found("HINGLISH", /\b(?:kab|aayega|hoga|bhaiya|batao|mera|kitne baje)\b/i) ? "HINGLISH" : "ENGLISH";
  const analysisOutcome = detected.includes("DOCUMENTS") || risks.some((risk) => restricted.has(risk))
    ? "restricted" : "offline";
  return { intents: detected, risks, language, warranty, evidence, analysisOutcome } as const;
}

export type Analysis = Omit<ReturnType<typeof analyse>, "analysisOutcome"> & {
  analysisOutcome: "offline" | "restricted" | "success" | "invalid" | "timeout" | "unavailable";
  needsReview?: boolean;
};
