import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase-server";

// Is the database reachable? And, called daily, keep it from pausing.
//
// On 27 November 2026 the Supabase project had been paused after seven
// days without a request, and every chat answered "Unknown chat link"
// until it was restored by hand. Two callers keep that from recurring:
//   - Vercel Cron, once a day (vercel.json): the request itself is the
//     activity that stops a free-plan project pausing;
//   - .github/workflows/health-check.yml, every hour: fails, and so
//     emails the owner, when this answers anything but 200.
//
// One tiny read: a count of tenants, head only, so no row leaves the
// database. No model call, nothing private in the answer, and nothing
// tenant-scoped: safe to leave public.
export const dynamic = "force-dynamic";

export async function GET() {
  const started = Date.now();
  const { error } = await supabaseServer.from("tenants").select("id", { head: true, count: "exact" }).limit(1);
  if (error) {
    console.error("[health] DATABASE UNREACHABLE", { error: String(error.message).slice(0, 200) });
    return NextResponse.json({ ok: false, db: "unreachable" }, { status: 503 });
  }
  return NextResponse.json({ ok: true, db: "ok", ms: Date.now() - started });
}
