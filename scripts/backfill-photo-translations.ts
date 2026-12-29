// Translate the photo requests that were saved before translations existed (lib/photo-request-i18n.ts).
//
//   WRITE (test tenants only):  SLUG=test-clinic LIVE=1 npx tsx scripts/backfill-photo-translations.ts
//   PREVIEW (writes nothing, touches no tenant): PREVIEW_FILE=rows.json LIVE=1 npx tsx scripts/backfill-photo-translations.ts
//
// PAID: one gpt-6-luna call per run (about $0.001), metered. The WRITE mode refuses any tenant that
// is not is_test. The PREVIEW mode reads a JSON file (the tenant's photo_requests, read elsewhere),
// prints what would be stored and writes nothing anywhere: that is how a real tenant's backfill is
// shown to the owner before anything is written.

import { readFileSync } from "node:fs";
import { isTestTenant, refusalMessage } from "../lib/test-tenant";
import { parsePhotoRequests } from "../lib/photo-request";
import { openAITranslate, textsToTranslate, translationCostUsd, withTranslations } from "../lib/photo-request-i18n";

async function main() {
  if (process.env.LIVE !== "1") {
    console.log("(skipped: one paid call — set LIVE=1 after the owner's yes)");
    return;
  }
  const { openai } = await import("../lib/openai");
  const preview = process.env.PREVIEW_FILE;
  if (preview) {
    const cfg = parsePhotoRequests(JSON.parse(readFileSync(preview, "utf8")));
    if (!cfg) return console.log("nothing to translate");
    const out = await withTranslations(cfg, openAITranslate(openai));
    console.log(`PREVIEW only, nothing written. Texts to translate: ${textsToTranslate(cfg).length}. Cost: $${translationCostUsd(out.tokens).toFixed(5)}`);
    console.log(JSON.stringify(out.config, null, 2));
    process.exitCode = out.ok ? 0 : 1;
    return;
  }
  const slug = process.env.SLUG;
  if (!slug) throw new Error("set SLUG (a test tenant) or PREVIEW_FILE");
  const { supabaseServer } = await import("../lib/supabase-server");
  const { data, error } = await supabaseServer.from("tenants").select("id, slug, settings").eq("slug", slug).maybeSingle();
  if (error || !data) throw new Error(`no tenant "${slug}"`);
  if (!isTestTenant(data.settings as { is_test?: boolean })) {
    console.error(refusalMessage(slug));
    process.exitCode = 1;
    return;
  }
  const cfg = parsePhotoRequests((data.settings as Record<string, unknown>).photo_requests);
  if (!cfg) return console.log(`${slug}: no photo requests, nothing to do`);
  const out = await withTranslations(cfg, openAITranslate(openai));
  if (!out.called) return console.log(`${slug}: already translated`);
  if (!out.ok || !out.config) {
    console.error("translation failed; nothing written");
    process.exitCode = 1;
    return;
  }
  const { recordUsage } = await import("../lib/usage");
  if (out.tokens) await recordUsage({ tenantId: data.id, callType: "photo_request_translation", provider: "openai", model: "gpt-6-luna", tokens: out.tokens });
  const settings = { ...(data.settings as Record<string, unknown>), photo_requests: out.config };
  const { error: writeError } = await supabaseServer.from("tenants").update({ settings }).eq("id", data.id);
  if (writeError) throw new Error(`write failed: ${writeError.message}`);
  console.log(`${slug}: stored translations for ${out.config.rows.length} rows${out.config.default_ask ? " and the default" : ""}. Cost: $${translationCostUsd(out.tokens).toFixed(5)}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
