// What the prompt cache reads and writes on each reply (docs/cache-analysis-2026-12-21.md). PAID.
//
//   LIVE=1 BASE_URL=http://localhost:3100 npx tsx scripts/measure-cache.ts
//
// Two 6-turn conversations on test-clinic, played one right after the other
// from fixed lines (no reactive answers, so the prompts are comparable):
// about $0.07 in all. Prints, per reply, the input tokens read from the
// cache, written to it, and the cost, from usage_events. Nothing is
// changed in the prompt: this only looks.

import { say } from "./_chat-client";

const A = ["Dental treatment", "implants", "Sam", "I want to eat properly again", "next month", "+44 7911 123456"];
const B = ["Hello, I need a dental crown", "a crown on a back tooth", "Lee", "it hurts when I chew", "in two weeks", "+44 7911 123457"];

async function main() {
  if (process.env.LIVE !== "1") {
    console.log("(skipped: 2 conversations of 6 turns; set LIVE=1 after stating the cost)");
    return;
  }
  const { supabaseServer: s } = await import("../lib/supabase-server");
  const ids: string[] = [];
  for (const lines of [A, B]) {
    const sid = crypto.randomUUID();
    ids.push(sid);
    for (const line of lines) {
      await say(sid, line, "test-clinic", { skipCapture: true });
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  await new Promise((r) => setTimeout(r, 12000));
  let total = 0;
  for (let i = 0; i < ids.length; i++) {
    const sid = ids[i];
    const { data } = await s
      .from("usage_events")
      .select("call_type, created_at, input_tokens, cache_read_input_tokens, cache_write_input_tokens, output_tokens, cost_usd")
      .eq("session_id", sid)
      .order("created_at");
    const rows = (data ?? []) as { call_type: string; input_tokens: number; cache_read_input_tokens: number; cache_write_input_tokens: number; cost_usd: number }[];
    console.log(`\nconversation ${i === 0 ? "A" : "B"} (${sid})`);
    let n = 0;
    for (const r of rows) {
      total += Number(r.cost_usd);
      if (r.call_type !== "chat_reply") continue;
      n++;
      console.log(`  reply ${n}: read ${r.cache_read_input_tokens}, write ${r.cache_write_input_tokens}, fresh ${r.input_tokens}, $${Number(r.cost_usd).toFixed(5)}`);
    }
  }
  console.log(`\nall calls: $${total.toFixed(4)}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 2;
});
