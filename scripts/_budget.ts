// A spending cap for paid runs, kept in the script rather than in a shell
// loop around it.
//
// On 2026-12-14 a guard written in bash around four runs never tracked a
// cent: a quoting error left the running total at its starting value, so
// it could not have stopped anything. The cap now lives here, is tested
// (scripts/test-budget.ts), and is checked before each paid conversation
// using what conversations have actually cost so far.

export class Budget {
  private spentUsd: number;
  private readonly costs: number[] = [];

  constructor(
    /** The most this run may spend, in USD. */
    readonly capUsd: number,
    /** What one conversation is expected to cost before any has run (a measured figure). */
    private readonly firstEstimateUsd: number,
    /** Spent before this run started, e.g. a measured turn. */
    alreadySpentUsd = 0
  ) {
    if (!(capUsd > 0)) throw new Error(`budget cap must be a positive number of USD, got ${capUsd}`);
    this.spentUsd = alreadySpentUsd;
  }

  get spent(): number {
    return this.spentUsd;
  }

  /** The next conversation's expected cost: the dearest one so far, or the first estimate. */
  get nextEstimate(): number {
    return this.costs.length ? Math.max(...this.costs) : this.firstEstimateUsd;
  }

  /** Whether one more conversation fits under the cap. */
  canStart(): boolean {
    return this.spentUsd + this.nextEstimate <= this.capUsd;
  }

  /** Records what a conversation actually cost. */
  add(costUsd: number): void {
    if (!Number.isFinite(costUsd) || costUsd < 0) throw new Error(`not a cost: ${costUsd}`);
    this.costs.push(costUsd);
    this.spentUsd += costUsd;
  }
}

/** CAP_USD (required for a paid run), FIRST_ESTIMATE_USD, ALREADY_SPENT_USD from the environment. */
export function budgetFromEnv(env: Record<string, string | undefined>, defaultFirstEstimate: number): Budget {
  const cap = Number(env.CAP_USD);
  if (!env.CAP_USD || !(cap > 0)) throw new Error("set CAP_USD (in USD) for a paid run: the run stops before it would pass it");
  return new Budget(cap, Number(env.FIRST_ESTIMATE_USD ?? defaultFirstEstimate), Number(env.ALREADY_SPENT_USD ?? 0));
}
