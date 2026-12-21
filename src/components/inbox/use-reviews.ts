import { useRef, useState } from "react";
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
  const session = useRef(initial.session);
  const revision = useRef(initial.revision);
  const retry = useRef({ key: "", operationId: "" });
  const inbox: ReviewedMail[] = baseline.map(mail => {
    const events = history[mail.id] ?? [];
    const review = reviewState(mail, events);
    return { ...mail, events, review, owner: review.owner };
  });

  const save: Save = async (mail, change) => {
    if (!session.current) {
      const start = () => post<{ session: string }>({ action: "start" });
      // Two tabs can both be open before the first save sets the cookie.
      const result = navigator.locks ? await navigator.locks.request("kelvin-session", start) : await start();
      session.current = result.session;
    }
    const payload = {
      message: mail.id, revision: mail.review.revision, evidenceHash: mail.evidenceHash, change,
    };
    const key = JSON.stringify(payload);
    if (key !== retry.current.key) retry.current = { key, operationId: crypto.randomUUID() };
    const result = await post<{ events: ReviewEvent[] }>({
      action: "save", ...payload, session: session.current, operationId: retry.current.operationId,
    });
    revision.current += result.events.length - mail.events.length;
    setHistory(old => ({ ...old, [mail.id]: result.events }));
  };

  async function reset() {
    if (!session.current) return;
    await post({ action: "reset", session: session.current, revision: revision.current });
    session.current = null;
    revision.current = 0;
    retry.current = { key: "", operationId: "" };
    setHistory({});
  }
  return { inbox, save, reset };
}
