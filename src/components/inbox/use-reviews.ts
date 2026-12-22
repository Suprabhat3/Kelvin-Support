import { useRef, useState } from "react";
import { initialSimulation, type Limits, type Simulation } from "@/core/operations";
import { reviewState, type ReviewedMail, type ReviewEvent } from "@/core/review";
import type { Mail } from "@/server/db/inbox";
import type { Change, loadReviews, ReviewRequest } from "@/server/db/reviews";

export type InitialReviews = Awaited<ReturnType<typeof loadReviews>>;
export type Save = (mail: ReviewedMail, change: Change) => Promise<void>;

async function post<T>(input: ReviewRequest): Promise<T> {
  const response = await fetch("/api/review", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

export function useReviews(baseline: Mail[], initial: InitialReviews) {
  const [history, setHistory] = useState(initial.history);
  const [simulation, setSimulation] = useState(initial.simulation);
  const [limits, setLimits] = useState<Limits>(initial.simulation);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const simulationRetry = useRef({ key: "", operationId: "" });
  const session = useRef(initial.session);
  const revision = useRef(initial.revision);
  const retry = useRef({ key: "", operationId: "" });
  const inbox: ReviewedMail[] = baseline.map(mail => {
    const events = history[mail.id] ?? [];
    const review = reviewState(mail, events);
    return { ...mail, events, review, owner: review.owner };
  });

  async function ensureSession() {
    if (!session.current) {
      const start = () => post<{ session: string }>({ action: "start" });
      // Two tabs can both be open before the first save sets the cookie.
      const result = navigator.locks ? await navigator.locks.request("kelvin-session", start) : await start();
      session.current = result.session;
    }
    return session.current;
  }

  async function savePreview({ freshnessMinutes, contactThreshold, scheduledVisits }: Limits) {
    setSaving(true);
    setError("");
    try {
      const sessionId = await ensureSession();
      const payload = { revision: simulation.version, limits: { freshnessMinutes, contactThreshold, scheduledVisits } };
      const key = JSON.stringify(payload);
      if (key !== simulationRetry.current.key) simulationRetry.current = { key, operationId: crypto.randomUUID() };
      const result = await post<{ simulation: Simulation }>({
        action: "simulate", session: sessionId, operationId: simulationRetry.current.operationId, ...payload,
      });
      revision.current++;
      setSimulation(result.simulation);
      setLimits(result.simulation);
    } catch (e) {
      setError(e instanceof Error && !(e instanceof TypeError) ? e.message : "Could not confirm preview. Retry or reload.");
    } finally {
      setSaving(false);
    }
  }

  const save: Save = async (mail, change) => {
    const sessionId = await ensureSession();
    const payload = {
      message: mail.id, revision: mail.review.revision, evidenceHash: mail.evidenceHash, change,
    };
    const key = JSON.stringify(payload);
    if (key !== retry.current.key) retry.current = { key, operationId: crypto.randomUUID() };
    const result = await post<{ events: ReviewEvent[] }>({
      action: "save", ...payload, session: sessionId, operationId: retry.current.operationId,
    });
    revision.current += result.events.length - mail.events.length;
    setHistory(old => ({ ...old, [mail.id]: result.events }));
  };

  async function reset() {
    if (saving) throw new Error("Wait for the preview to finish saving.");
    if (session.current) await post({ action: "reset", session: session.current, revision: revision.current });
    setSimulation(initialSimulation);
    setLimits(initialSimulation);
    setError("");
    session.current = null;
    revision.current = 0;
    retry.current = { key: "", operationId: "" };
    setHistory({});
  }
  return { inbox, save, reset, preview: { simulation, limits, setLimits, saving, error, savePreview } };
}
