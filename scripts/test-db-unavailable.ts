// A database outage is our outage, not an unknown chat link.
//
//   npx tsx scripts/test-db-unavailable.ts
//
// FREE. Reads the source of the four callers (importing them would
// construct the database client, which a free test must not), and checks
// the fallback sentence chosen when no tenant settings can be read.
//
// On 27 November 2026, with the Supabase project paused, every chat
// answered 404 "Unknown chat link": no reply, nothing in the logs.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { safeFallbackFor } from "../lib/safe-fallback";

let bad = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  if (!pass) {
    bad++;
    console.log(`FAIL  ${name}${detail ? `\n      ${detail}` : ""}`);
  } else {
    console.log(`  ok  ${name}`);
  }
};
const read = (p: string) => readFileSync(join(__dirname, "..", p), "utf8").replace(/\r\n/g, "\n");

const resolver = read("lib/resolve-tenant.ts");
check("the lookup throws TenantStoreUnavailable on a database error", /if \(error\) \{[\s\S]{0,200}throw new TenantStoreUnavailable\(error\);/.test(resolver));
check("and logs it loudly, by name", /DATABASE UNREACHABLE/.test(resolver));
check("an unknown slug is still null (not found)", /if \(!data\) return null;/.test(resolver));

const route = read("app/api/chat/route.ts");
check(
  "the chat route serves the safe fallback, degraded, on a database outage",
  /if \(error instanceof TenantStoreUnavailable\) \{[\s\S]{0,500}return NextResponse\.json\(\{ reply: await degradedReply\(body\), degraded: true \}\);/.test(route)
);
check("before treating it as a model failure", route.indexOf("error instanceof TenantStoreUnavailable") < route.indexOf("const failure = classifyModelError(error);"));
check("the fallback itself cannot fail on the same outage (its lookup is caught)", /async function degradedReply[\s\S]{0,600}try \{[\s\S]{0,300}resolveTenantBySlug\(slug\)[\s\S]{0,300}\} catch \{/.test(route));
check("an unknown link is still a 404", /if \(!tenant\) \{\s*return NextResponse\.json\(\{ error: "Unknown chat link" \}, \{ status: 404 \}\);/.test(route));

for (const p of ["app/api/chat/resume/route.ts", "app/api/upload/route.ts"]) {
  const src = read(p);
  check(`${p}: 503 "temporarily unavailable" on a database outage`, /error instanceof TenantStoreUnavailable[\s\S]{0,120}status: 503/.test(src));
}

const page = read("app/chat/[slug]/page.tsx");
check("the chat page says \"temporarily unavailable\", not \"isn't valid\"", /if \(tenant === "unavailable"\) \{[\s\S]{0,400}temporarily unavailable/.test(page));
check("and still calls an unknown link invalid", /if \(!tenant\) \{[\s\S]{0,400}isn&apos;t valid/.test(page));

// With the database down, no chat language can be read: the visitor's own script decides.
check("the fallback answers an Arabic visitor in Arabic with no settings", safeFallbackFor(["مرحبا، أفكر في زراعة الأسنان"], undefined) === safeFallbackFor(["مرحبا"], "ar"));
check("and an English visitor in English", safeFallbackFor(["hi, I'm looking into full dental implants"], undefined) === safeFallbackFor(["hello"], "en"));

if (bad > 0) {
  console.log(`\n${bad} failed`);
  process.exitCode = 1;
} else {
  console.log("\na database outage serves the safe fallback and says so; an unknown link is still unknown");
}
