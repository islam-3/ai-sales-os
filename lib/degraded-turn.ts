// A chat turn answered with the safe fallback, as a row for degraded_turns
// (supabase/migrations/20261226000000_degraded_turns.sql). Pure: the route
// writes it after the reply, fire-and-forget.

import type { ModelFailure } from "./model-errors";

export type DegradedTurnRow = {
  source: "model" | "database";
  kind: string;
  status: number | null;
  retryable: boolean | null;
  slug: string | null;
  session_id: string | null;
  detail: string;
};

const text = (v: unknown) => (typeof v === "string" && v ? v.slice(0, 120) : null);

/** The row for a failed model turn. `body` is the request body: only the slug and session id are read, never the message. */
export function degradedModelTurn(failure: Pick<ModelFailure, "kind" | "status" | "retryable" | "detail">, body: Record<string, unknown>): DegradedTurnRow {
  return {
    source: "model",
    kind: failure.kind,
    status: typeof failure.status === "number" ? failure.status : null,
    retryable: failure.retryable,
    slug: text(body.slug),
    session_id: text(body.sessionId),
    detail: failure.detail.slice(0, 300),
  };
}

/** The row for a turn lost because the database could not be asked. */
export function degradedDatabaseTurn(detail: unknown, body: Record<string, unknown>): DegradedTurnRow {
  return {
    source: "database",
    kind: "database",
    status: null,
    retryable: true,
    slug: text(body.slug),
    session_id: text(body.sessionId),
    detail: String((detail as { message?: string })?.message ?? detail).slice(0, 300),
  };
}
