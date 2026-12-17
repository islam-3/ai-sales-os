// Finding a smoke run in usage_events: pure, shared by
// scripts/report-smoke-cost.ts and tested offline in
// scripts/test-smoke-runs.ts.
//
// A smoke run is the six one-per-failure-class conversations of seven
// turns (the CORE, recognised by shape) plus whatever the same CI run
// played after them: the passive and the engaged visitor (since
// 2026-12-02 and 2026-12-15), 13 to 21 turns each. Those were left out
// until 2026-12-17, so the report said $0.27 for a run that cost $0.47
// (f4a71f3: $0.4642, 19203dc: $0.4716, whole run window).
//
// The run window: from the first core session to the last session that
// starts before the run has been quiet for FOLLOW_GAP_MS. The
// conversations follow one another: measured on the CI runs of 2026-12-02
// to 2026-12-17 each starts 1-12 s after the previous one's last call,
// however long that one took. 45 s is four times the widest gap seen. At
// 5 min, three small sessions of a separate check 108 s after the run of
// 2026-11-20 (f41ebdc) were counted into it.

export const SMOKE_SESSIONS = 6;
export const SMOKE_TURNS = 7;
export const SMOKE_REPLIES = SMOKE_SESSIONS * SMOKE_TURNS;

/** Two sessions starting this far apart belong to the same core. */
export const RUN_GAP_MS = 5 * 60 * 1000;
/** A session starting this long after the run's last call is not part of it. */
export const FOLLOW_GAP_MS = 45 * 1000;

export type Session = { id: string; start: number; end: number; replies: number; cost: number; calls: number };
export type Run = {
  /** The six seven-turn conversations, or fewer in a partial cluster. */
  sessions: Session[];
  /** Whatever followed in the same run window: the passive and the engaged visitor. */
  extra: Session[];
  start: number;
  /** The last call of the whole run. */
  end: number;
  replies: number;
  cost: number;
  calls: number;
};

const add = (r: Run, s: Session) => {
  r.replies += s.replies;
  r.cost += s.cost;
  r.calls += s.calls;
  r.end = Math.max(r.end, s.end);
};

/**
 * Seven-turn clusters first (shape, then the gap between consecutive
 * sessions, closing a run once it is full: clustering on time alone put a
 * real run in the wrong pile on 2026-10-17), then each full six-session
 * core takes the sessions that follow it in its window.
 */
export function findRuns(sessions: Session[]): { smoke: Run[]; other: Run[] } {
  const sorted = [...sessions].sort((a, b) => a.start - b.start);
  const candidates = sorted.filter((s) => s.replies >= SMOKE_TURNS - 1 && s.replies <= SMOKE_TURNS + 1);

  const runs: Run[] = [];
  for (const s of candidates) {
    const last = runs[runs.length - 1];
    const previous = last?.sessions[last.sessions.length - 1];
    if (last && previous && last.sessions.length < SMOKE_SESSIONS && s.start - previous.start <= RUN_GAP_MS) {
      last.sessions.push(s);
      add(last, s);
    } else {
      runs.push({ sessions: [s], extra: [], start: s.start, end: s.end, replies: s.replies, cost: s.cost, calls: s.calls });
    }
  }

  const looksLikeSmoke = (r: Run) =>
    r.sessions.length === SMOKE_SESSIONS && r.replies >= SMOKE_REPLIES - 6 && r.replies <= SMOKE_REPLIES + 6;
  const smoke = runs.filter(looksLikeSmoke);
  const other = runs.filter((r) => !looksLikeSmoke(r));

  // Sessions of any run (core or not) are never taken into another run.
  const claimed = new Set(runs.flatMap((r) => r.sessions.map((s) => s.id)));
  for (const run of smoke) {
    for (const s of sorted) {
      if (claimed.has(s.id) || s.start < run.start) continue;
      if (s.start > run.end + FOLLOW_GAP_MS) break; // sorted by start: nothing later can join
      run.extra.push(s);
      claimed.add(s.id);
      add(run, s);
    }
  }
  return { smoke, other };
}
