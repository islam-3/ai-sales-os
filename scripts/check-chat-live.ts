// Is production chat answering properly right now?
//
//   LIVE=1 BASE_URL=https://... npx tsx scripts/check-chat-live.ts
//
// PAID: one real chat turn on test-clinic, about $0.0055 (reply,
// extraction, classifier; capture skipped). Run every 6 hours by
// .github/workflows/health-check.yml, whose failure emails the owner.
//
// Fails (exit 1) when the answer is not HTTP 200, is marked degraded,
// is empty, or is one of the safe fallback sentences: each of those is
// a visitor not getting a real reply. On 27 November 2026 chat had been
// failing for an unknown stretch, up to a week, and nothing said so.

import { allSafeFallbacks } from "../lib/safe-fallback";

const BASE = (process.env.BASE_URL ?? "").replace(/\/$/, "");
const SLUG = process.env.SLUG ?? "test-clinic";

async function main() {
  if (process.env.LIVE !== "1" || !BASE) {
    console.log("(skipped: one paid chat turn — set LIVE=1 and BASE_URL)");
    return;
  }
  const sessionId = crypto.randomUUID();
  const started = Date.now();
  let status = 0;
  let body: { reply?: string; degraded?: boolean; error?: string } = {};
  try {
    const res = await fetch(`${BASE}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "hi, I'm looking into full dental implants", sessionId, slug: SLUG, skipCapture: true, automated: true }),
      signal: AbortSignal.timeout(60_000),
    });
    status = res.status;
    body = await res.json().catch(() => ({}));
  } catch (e) {
    console.error(`CHAT CHECK FAILED: no answer from ${BASE}/api/chat: ${(e as Error).message}`);
    process.exitCode = 1;
    return;
  }
  const reply = String(body.reply ?? "").trim();
  const fallback = allSafeFallbacks().some((f) => reply.startsWith(f.slice(0, 25)));
  const problems = [
    status !== 200 && `HTTP ${status}${body.error ? ` (${body.error})` : ""}`,
    body.degraded === true && "marked degraded",
    !reply && "empty reply",
    fallback && "the safe fallback sentence",
  ].filter(Boolean);
  console.log(`${SLUG} · ${Date.now() - started} ms · session ${sessionId}\n  ${reply.slice(0, 160)}`);
  if (problems.length) {
    console.error(`CHAT CHECK FAILED: ${problems.join(", ")}`);
    process.exitCode = 1;
  } else {
    console.log("chat ok");
  }
}

main();
