// Which provider served every model call since a moment, across ALL tenants.
//
//   DOTENV_CONFIG_PATH=.env.local npx tsx -r dotenv/config \
//     scripts/check-provider-since.ts <ISO time> [slug for the per-call breakdown]
//
// FREE and read-only: usage_events only. Written for the switch to OpenAI
// (2026-11-20): after the deploy, every row must say provider "openai".
// With a slug, it also breaks that tenant's cost down per conversation
// and per call, for the README's cost table.

async function main() {
  const since = process.argv[2];
  if (!since) throw new Error("usage: check-provider-since.ts <ISO time> [slug]");
  const { supabaseServer: s } = await import("../lib/supabase-server");
  const { data: tenants } = await s.from("tenants").select("id, slug");
  const slugOf = new Map((tenants ?? []).map((t) => [t.id, t.slug]));
  const rows: { tenant_id: string; session_id: string | null; call_type: string; provider: string; model: string; cost_usd: number }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await s.from("usage_events").select("tenant_id, session_id, call_type, provider, model, cost_usd").gte("created_at", since).range(from, from + 999);
    if (error) throw error;
    rows.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  const notOpenAI = rows.filter((r) => r.provider !== "openai");
  console.log(`since ${since}: ${rows.length} usage rows, ${notOpenAI.length} not OpenAI`);
  const byTenant = new Map<string, Map<string, number>>();
  for (const r of rows) {
    const t = slugOf.get(r.tenant_id) ?? r.tenant_id;
    const m = byTenant.get(t) ?? byTenant.set(t, new Map()).get(t)!;
    m.set(`${r.provider} ${r.call_type} ${r.model}`, (m.get(`${r.provider} ${r.call_type} ${r.model}`) ?? 0) + 1);
  }
  for (const [t, m] of Array.from(byTenant)) console.log(`  ${t}: ${Array.from(m).map(([k, n]) => `${k} ×${n}`).join(", ")}`);
  if (notOpenAI.length) console.log("NOT OPENAI:", JSON.stringify(notOpenAI.slice(0, 10)));

  const slug = process.argv[3];
  if (slug) {
    const own = rows.filter((r) => slugOf.get(r.tenant_id) === slug && r.session_id);
    const sessions = new Set(own.map((r) => r.session_id));
    const per = new Map<string, { calls: number; cost: number }>();
    for (const r of own) {
      const k = `${r.call_type} (${r.model})`;
      const v = per.get(k) ?? per.set(k, { calls: 0, cost: 0 }).get(k)!;
      v.calls++;
      v.cost += Number(r.cost_usd);
    }
    const total = own.reduce((a, r) => a + Number(r.cost_usd), 0);
    console.log(`\n${slug}: ${sessions.size} conversations, $${(total / Math.max(1, sessions.size)).toFixed(5)} per conversation`);
    for (const [k, v] of Array.from(per).sort((a, b) => b[1].cost - a[1].cost)) {
      console.log(`  ${k.padEnd(48)} ${(v.calls / sessions.size).toFixed(2)} per conv, $${(v.cost / v.calls).toFixed(6)} each, $${(v.cost / sessions.size).toFixed(5)} per conv`);
    }
  }
  if (notOpenAI.length) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 2;
});

export {};
