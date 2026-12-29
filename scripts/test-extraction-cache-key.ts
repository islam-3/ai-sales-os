// The extraction's prompt cache key is per tenant, never per session. Free, offline.
import { extractionCacheKey } from "../lib/lead-extraction";
import { readFileSync } from "node:fs";
import { join } from "node:path";
let failed = 0;
const check = (n: string, p: boolean) => { console.log(`${p ? "  ok " : "FAIL "} ${n}`); if (!p) failed++; };
check("the same tenant gives the same key", extractionCacheKey("t1") === extractionCacheKey("t1"));
check("another tenant gives another key", extractionCacheKey("t1") !== extractionCacheKey("t2"));
const route = readFileSync(join(__dirname, "..", "app/api/chat/route.ts"), "utf8");
check("the route passes the tenant key, not the session id", /callLeadExtraction\(openai, model, language, turns, extractionCacheKey\(tenantId\)\)/.test(route));
console.log(failed ? `\n${failed} FAILING` : "\nall ok");
process.exitCode = failed ? 1 : 0;
