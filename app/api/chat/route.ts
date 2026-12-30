import { NextRequest, NextResponse } from "next/server";
import { openai } from "@/lib/openai";
import { supabaseServer } from "@/lib/supabase-server";
import { isValidSessionId } from "@/lib/constants";
import { resolveTenantBySlug, TenantStoreUnavailable } from "@/lib/resolve-tenant";
import { checkContactForm, gateTurn, saveLockedLead } from "@/lib/usage-gate";
import { GATE_TEXTS, isLocked } from "@/lib/usage-access";
import { BEHAVIOUR_PROMPT, buildSystemPrompt, businessFactsForJudge } from "@/lib/business-prompt";
import { recordUsage } from "@/lib/usage";
import { recordConversationStart } from "@/lib/conversation-metering";
import { keepAlive } from "@/lib/keep-alive";
import { formatEntryForPrompt } from "@/lib/knowledge-base";
import { buildConversationStateBlock, detectHesitation, hasContactDetails, hesitationApplies, isNearingClose } from "@/lib/conversation-state";
import {
  ASKS,
  collectedItems,
  ensureHesitationDoor,
  ensureReachUs,
  numberRefused,
  onceWhatsapp,
  photoPutOff,
  withoutContactAsks,
  withoutNameAsks,
  withoutPhotoFine,
  withoutPhotoMentions,
  dropName,
  ensureHelpQuestion,
  ensureLeadStep,
  type LeadStep,
  ensureLeads,
  ensureWhatsapp,
  photoDeferred,
  reasked,
  withoutReaskedItems,
  withoutRepeatedQuestion,
  knownName,
  mustLead,
  statesNextStep,
  nextLeadStep,
  reflectionDue,
  reflects,
  requiredLeadItems,
  visitorGoal,
} from "@/lib/lead-steps";
import { factsQueryText, selectBusinessFacts } from "@/lib/business-facts";
import { generateEmbedding } from "@/lib/embeddings";
import { decidePriceStep, ensurePriceStep } from "@/lib/price-next-step";
import {
  GENERATED_LEAD_FIELDS,
  dropUnsupportedNumbers,
  leadLanguage,
} from "@/lib/lead-language";
import { enforceSingleQuestion, stripMarkup } from "@/lib/strip-markup";
import { untracedFigures } from "@/lib/reply-accuracy";
import { detectScript, resolveVisitorLanguage } from "@/lib/visitor-language";
import { resolveLanguageCode } from "@/lib/languages";
import { NO_SIGNALS, readVisitorSignals, signalsAvailable } from "@/lib/visitor-signals";
import { parseEmbedding } from "@/lib/vectors";
import { coverageProbes, relevantDimensions, withPhotoSetting, type ProbeVectors } from "@/lib/coverage-relevance";
import { readAnsweredDimensions } from "@/lib/coverage-answered";
import {
  INTERNAL_STATE_CLOSE,
  INTERNAL_STATE_OPEN,
  containsInternalState,
  stripInternalState,
} from "@/lib/reply-guard";
import { safeFallbackFor } from "@/lib/safe-fallback";
import { classifyModelError } from "@/lib/model-errors";
import { captureIfUnanswered, shouldJudge } from "@/lib/capture-unanswered";
import { withoutRepeatedStatements } from "@/lib/said-before";
import { contactOpen, shapePhotoAsk, visitorOfferedPhoto } from "@/lib/photo-order";
import { photoTranslationMissing } from "@/lib/photo-request-i18n";
import { pickPhotoAsk } from "@/lib/photo-request";
import { handoffsSoFar, MAX_HANDOFF_REPLIES, withoutTeamMentions } from "@/lib/team-mentions";
import { extractionCacheKey } from "@/lib/lead-extraction";
import { degradedDatabaseTurn, degradedModelTurn, type DegradedTurnRow } from "@/lib/degraded-turn";
import { parseLeadSource, type LeadSource } from "@/lib/lead-source";
import { notifyNewLead, resendSender, staleSending } from "@/lib/new-lead-email";
import { ensureQuoteSent } from "@/lib/quote-sent";
import type { TenantSettings } from "@/lib/tenant-settings";
import { isAutomatedRun, OPENAI_STACK, shouldSkipCapture, testExtractionModel, testFallbackDrill, testOnlyResponseFields, testReplyModel } from "@/lib/test-tenant";
import { openAIReply, replyModelChain, toOpenAIReplyRequest, type ChatMessage, type PromptBlock } from "@/lib/reply-openai";
import { withOpenAIFallback } from "@/lib/openai-fallback";
import {
  LEAD_EXTRACTION_MAX_TOKENS,
  callLeadExtraction,
  extractionTurns,
  transcriptText,
  type ExtractedLead,
  type TranscriptTurn,
} from "@/lib/lead-extraction";


// Lead extraction runs on EVERY visitor turn, with the transcript cached
// turn by turn. The model, the request and why both look the way they do
// are in lib/lead-extraction.ts.
const EMBEDDING_MODEL = "text-embedding-3-small";

/** Said once per instance, not per turn. */
let warnedAboutMeta = false;
const MATCH_COUNT = 3;

// ─────────────────────────────────────────────────────────────────────
// TEMPORARY: RAG retrieval is switched off, deliberately.
//
// Every categorised knowledge_base row for the tenant is already sent in
// full on every turn (see getKnowledgeEntries + buildKnowledgeSection).
// RAG then selected its top matches from that same table, so the block it
// added was verbatim duplication of text already in the prompt —
// measured at 3/3 matches for Demo Clinic — costing ~150 extra input
// tokens per turn and telling the model nothing new.
//
// RE-ENABLE THIS when the knowledge base grows large enough that sending
// it wholesale stops being practical. At that point the relationship
// inverts: retrieval becomes the primary mechanism and the full dump
// should be dropped instead. Roughly, revisit once a tenant exceeds a few
// dozen entries — Demo Clinic's 8 entries cost ~460 tokens, so ~80
// entries would add ~4,600 tokens to every single turn.
//
// Safe only while BOTH remain true:
//   1. the full dump is still being sent, and
//   2. every knowledge_base row has a category — the dump filters on
//      `category is not null` while match_knowledge_base does not, so a
//      null-category row would be reachable ONLY via RAG and would
//      silently vanish from the prompt. The settings form requires a
//      category, and a check confirmed zero such rows exist.
//
// The retrieval code below is intact and unmodified; only this flag gates
// its use.
const RAG_RETRIEVAL_ENABLED = false;
// ─────────────────────────────────────────────────────────────────────
// Cosine similarity is roughly 0-1 for related text with this model; below
// this, a match is more likely noise than something worth grounding on.
const SIMILARITY_THRESHOLD = 0.3;

// ── Coverage relevance, computed once per process ─────────────────────
//
// Which pre-close questions a business needs asked is a property of that
// business, not of the conversation. Derived from its own knowledge
// entries by meaning, using vectors already stored against them, so it
// works whatever language the visitor or the entries are written in.
//
// The probe vectors are the only new embedding work, and they are
// embedded ONCE per process in a single batched call - the probes are
// fixed strings, not tenant data.
let probeVectorsPromise: Promise<ProbeVectors> | null = null;

function getProbeVectors(): Promise<ProbeVectors> {
  if (!probeVectorsPromise) {
    probeVectorsPromise = (async () => {
      try {
        const probes = coverageProbes();
        const res = await openai.embeddings.create({
          model: EMBEDDING_MODEL,
          input: probes.map((p) => p.text),
        });
        const out: ProbeVectors = {};
        probes.forEach((probe, i) => {
          out[probe.id] = res.data[i].embedding;
        });
        return out;
      } catch (error) {
        // Empty means "we could not tell", and relevantDimensions treats
        // that as every dimension being relevant. Coverage going SILENT
        // is the failure being fixed; asking a question already answered
        // is a much smaller one.
        console.warn("[coverage] could not embed probes:", String((error as Error)?.message).slice(0, 100));
        probeVectorsPromise = null;
        return {};
      }
    })();
  }
  return probeVectorsPromise;
}

type KnowledgeMatch = {
  id: string;
  title: string | null;
  content: string;
  category: string | null;
  similarity: number;
};

// Embeds the user's message and looks up the most relevant knowledge_base
// entries for this tenant. Returns null on any failure or when nothing
// clears the similarity bar — callers should just proceed without context.
async function getRelevantContext(
  query: string,
  tenantId: string,
  sessionId: string
): Promise<{ text: string } | null> {
  try {
    const embeddingResponse = await openai.embeddings.create({
      model: EMBEDDING_MODEL,
      input: query,
    });
    const queryEmbedding = embeddingResponse.data[0].embedding;

    // Not awaited: cost tracking must never add latency to a reply the
    // visitor is waiting on. recordUsage never rejects.
    void recordUsage({
      tenantId,
      sessionId,
      callType: "rag_embedding",
      provider: "openai",
      model: EMBEDDING_MODEL,
      // Embeddings bill on prompt tokens only; there is no output side.
      tokens: { inputTokens: embeddingResponse.usage?.prompt_tokens ?? 0 },
    });

    const { data: matches, error } = await supabaseServer.rpc("match_knowledge_base", {
      query_embedding: queryEmbedding,
      match_tenant_id: tenantId,
      match_count: MATCH_COUNT,
    });

    if (error) {
      console.error("Knowledge base retrieval failed:", error);
      return null;
    }

    const relevant = ((matches ?? []) as KnowledgeMatch[]).filter(
      (m) => m.similarity >= SIMILARITY_THRESHOLD
    );

    if (relevant.length === 0) return null;

    return {
      text: `Relevant information about the business:\n${relevant
        .map((m) => formatEntryForPrompt({ title: m.title ?? "", content: m.content }))
        .join("\n\n")}`,
    };
  } catch (err) {
    console.error("Failed to generate embedding for retrieval:", err);
    return null;
  }
}

type KnowledgeEntry = {
  id: string;
  /**
   * The stored vector. Not used to build the prompt — it is compared
   * against the coverage probes to work out which pre-close questions
   * this business calls for. Null if the entry was never embedded.
   */
  embedding: number[] | null;
  title: string;
  category: string;
  content: string;
};

// Every knowledge_base row for this tenant that has a category, with its
// full verbatim content — not just the category name. The checklist in the
// behaviour prompt requires the assistant to use these exact facts rather
// than inventing generic statements about a category.
async function getKnowledgeEntries(tenantId: string): Promise<KnowledgeEntry[]> {
  const { data, error } = await supabaseServer
    .from("knowledge_base")
    .select("id, title, category, content, embedding")
    .eq("tenant_id", tenantId)
    .not("category", "is", null)
    .order("category");

  if (error) {
    console.error("Failed to fetch knowledge_base entries:", error);
    return [];
  }

  return (data ?? [])
    .filter(
      (row): row is typeof row & { category: string } =>
        typeof row.category === "string" && row.category.length > 0
    )
    .map((row) => ({
      id: row.id,
      embedding: parseEmbedding(row.embedding),
      title: row.title ?? "",
      category: row.category,
      content: row.content,
    }));
}

// Renders the fetched entries into a labeled, per-category block of
// verbatim content plus the list of distinct category names — both get
// appended to the system prompt for this turn.
function buildKnowledgeSection(entries: KnowledgeEntry[]): string | null {
  if (entries.length === 0) return null;

  const byCategory = new Map<string, string[]>();
  for (const entry of entries) {
    const existing = byCategory.get(entry.category) ?? [];
    existing.push(formatEntryForPrompt(entry));
    byCategory.set(entry.category, existing);
  }

  const categoryList = Array.from(byCategory.keys()).join(", ");
  const categoryBlocks = Array.from(byCategory.entries())
    .map(([category, contents]) => `[${category}]\n${contents.join("\n")}`)
    .join("\n\n");

  return `These are the distinct categories of information available to you about this business: ${categoryList}. Per the checklist above, you must work through every one of these — one per message, with a follow-up after each — before asking for their phone number.

Here is the business's actual information, organized by category. Use these exact facts, numbers, and details when you share information — never paraphrase them into something generic:

${categoryBlocks}`;
}

// The extraction prompt now depends on the team's language and the
// business's own service and brand names, so it is built per tenant in
// lib/lead-language.ts rather than being a constant here.

type LeadProfileRow = {
  id: string;
  name: string | null;
  contact_info: string | null;
  qualification_data: Record<string, unknown> | null;
};

// Fetches this session's lead_profile row, or null if none exists yet.
async function getLeadProfile(sessionId: string, tenantId: string): Promise<LeadProfileRow | null> {
  const { data, error } = await supabaseServer
    .from("lead_profile")
    .select("id, name, contact_info, qualification_data")
    .eq("tenant_id", tenantId)
    .eq("session_id", sessionId)
    .maybeSingle();

  if (error) {
    console.error("Failed to look up lead_profile:", error);
    return null;
  }
  return data;
}

// Creates or updates this session's lead_profile row — the one shared
// upsert path for anything that needs to write to it (photo attachments,
// extracted lead info, ...), so there's always exactly one row per
// session_id. `qualification_data` is shallow-merged onto whatever's
// already stored, so unrelated existing keys (like "attachments") are
// preserved unless the caller explicitly overwrites them. `name`,
// `contact_info`, `ai_summary`, and `qualification_score` are dedicated
// columns and are only set when provided — passing one as `undefined`
// leaves the existing column value untouched rather than clearing it.
async function upsertLeadProfile(
  sessionId: string,
  tenantId: string,
  updates: {
    name?: string | null;
    contact_info?: string | null;
    ai_summary?: string | null;
    qualification_score?: number | null;
    qualification_data?: Record<string, unknown>;
  }
) {
  const existing = await getLeadProfile(sessionId, tenantId);

  const mergedQualificationData: Record<string, unknown> = {
    ...(existing?.qualification_data ?? {}),
    ...(updates.qualification_data ?? {}),
  };
  // The source is the FIRST one given: a later request never replaces it.
  if (existing?.qualification_data?.source) mergedQualificationData.source = existing.qualification_data.source;

  const row: Record<string, unknown> = {
    tenant_id: tenantId,
    session_id: sessionId,
    qualification_data: mergedQualificationData,
  };
  if (updates.name !== undefined) row.name = updates.name;
  if (updates.contact_info !== undefined) row.contact_info = updates.contact_info;
  if (updates.ai_summary !== undefined) row.ai_summary = updates.ai_summary;
  if (updates.qualification_score !== undefined) {
    row.qualification_score = updates.qualification_score;
  }

  if (!existing) {
    const { error } = await supabaseServer.from("lead_profile").insert(row);
    if (error) console.error("Failed to create lead_profile:", error);
    return;
  }

  const { error } = await supabaseServer.from("lead_profile").update(row).eq("id", existing.id);
  if (error) console.error("Failed to update lead_profile:", error);
}

// The new-lead email: the effects (database claim, owner address, Resend)
// around lib/new-lead-email.ts, which holds the rules. The claim is an
// update of lead_profile.owner_notified_at where it is still null, so two
// turns racing, or a later correction of the number, can never send twice.
async function notifyOwnerOfNewLead(
  sessionId: string,
  tenantId: string,
  notify: { automated: boolean; settings: TenantSettings; businessName: string; source?: LeadSource }
) {
  const { data: row, error } = await supabaseServer
    .from("lead_profile")
    .select("id, session_id, name, contact_info, qualification_score, qualification_data, owner_notified_at, created_at")
    .eq("tenant_id", tenantId)
    .eq("session_id", sessionId)
    .maybeSingle();
  if (error) {
    console.error("[lead-email] could not read the lead", { sessionId, tenantId, error: String(error.message).slice(0, 160) });
    return;
  }
  // Claimed earlier but the send never finished (the instance stopped between the claim and
  // the send): one more try, once the claim is old enough that nothing can still be running.
  const stale = Boolean(row && staleSending(row.qualification_data, row.owner_notified_at));
  if (!row || (row.owner_notified_at && !stale) || !row.contact_info) return;
  // A locked lead is not shown to the owner yet (over the plan, or no active plan), so no email.
  if (isLocked(row.qualification_data)) {
    console.info("[lead-email] skipped", { sessionId, tenantId, reason: "lead is locked" });
    return;
  }

  const configured = Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
  // The account email is read only when an email will actually go out.
  let ownerEmail: string | null = null;
  if (configured && !notify.automated && !notify.settings.notifications?.email_to) {
    const { data: tenantRow } = await supabaseServer.from("tenants").select("owner_user_id").eq("id", tenantId).maybeSingle();
    if (tenantRow?.owner_user_id) {
      const { data } = await supabaseServer.auth.admin.getUserById(tenantRow.owner_user_id);
      ownerEmail = data?.user?.email ?? null;
    }
  }
  const result = await notifyNewLead(
    {
      automated: notify.automated,
      settings: notify.settings,
      lead: row,
      ownerEmail,
      businessName: notify.businessName,
      env: {
        RESEND_API_KEY: process.env.RESEND_API_KEY,
        EMAIL_FROM: process.env.EMAIL_FROM,
        APP_URL: process.env.APP_URL,
        VERCEL_PROJECT_PRODUCTION_URL: process.env.VERCEL_PROJECT_PRODUCTION_URL,
      },
    },
    {
      claim: async () => {
        // Compare-and-swap: from "not claimed", or from the exact stale claim this turn saw.
        let query = supabaseServer.from("lead_profile").update({ owner_notified_at: new Date().toISOString() }).eq("id", row.id);
        query = stale && row.owner_notified_at ? query.eq("owner_notified_at", row.owner_notified_at) : query.is("owner_notified_at", null);
        const { data } = await query.select("id");
        return Array.isArray(data) && data.length === 1;
      },
      record: async (state) => {
        // Read just before writing, so nothing the extraction stored a moment ago is overwritten.
        const { data: current } = await supabaseServer.from("lead_profile").select("qualification_data").eq("id", row.id).maybeSingle();
        const merged = { ...(current?.qualification_data ?? {}), lead_email: { ...state, at: new Date().toISOString() } };
        const { error: writeError } = await supabaseServer.from("lead_profile").update({ qualification_data: merged }).eq("id", row.id);
        if (writeError) console.error("[lead-email] could not record the status", { sessionId, tenantId, error: String(writeError.message).slice(0, 160) });
      },
      release: async () => {
        await supabaseServer.from("lead_profile").update({ owner_notified_at: null }).eq("id", row.id);
      },
      send: resendSender(process.env.RESEND_API_KEY ?? ""),
      log: (message, detail) => console.error(message, { sessionId, tenantId, detail: String((detail as Error)?.message ?? detail).slice(0, 200) }),
    }
  );
  // Said once per lead turn, so a skipped send is explained in the logs:
  // no key, no sender, switch off, automated run, no address.
  if (result.outcome === "failed") console.error("[lead-email] not sent", { sessionId, tenantId, reason: result.reason });
  else if (result.outcome === "skipped" && result.reason !== "already notified") console.info("[lead-email] skipped", { sessionId, tenantId, reason: result.reason });
  else if (result.outcome === "sent") console.info("[lead-email] sent", { sessionId, tenantId });
}

// Runs a lightweight extraction pass over the full conversation so far and
// upserts whatever structured lead info it finds. Deliberately not awaited
// by the caller — it must never delay the reply shown to the user. Every
// failure path (API error, unparseable JSON) is caught and logged here so
// the returned promise always resolves, never rejects.
async function extractAndSaveLead(
  sessionId: string,
  tenantId: string,
  /** The whole conversation so far, this turn included. See extractionTurns. */
  turns: TranscriptTurn[],
  /** The language the team reads leads in. */
  language: string,
  /** The visitor's own messages, for deciding what language to route this lead in. */
  visitorMessages: string[],
  /** The OpenAI model to extract with: OPENAI_STACK.extraction, or a test tenant's experiment. */
  model: string,
  /** What the new-lead email needs (lib/new-lead-email.ts). */
  notify: { automated: boolean; settings: TenantSettings; businessName: string; source?: LeadSource }
) {
  try {
    // The transcript handed in here is the visitor's words as they typed
    // them, and it stays that way: it is stored untranslated by design,
    // because tone, urgency, hesitation and exact medical wording are all
    // evidence, and a mistranslated "I have diabetes" is a real risk.
    // Only what the model writes ABOUT them below is in the team's
    // language. Reading the visitor's own words in translation is the
    // intended follow-up — a lead transcript view with an on-demand,
    // per-message translate action that never writes to storage — not a
    // gap left here by accident.
    // The cache key is the TENANT, like the reply's and the judge's: the
    // instructions are the same for every conversation of a tenant, and a
    // key per session made each new conversation write them again at 1.25x
    // instead of reading them at 0.05x (lib/lead-extraction.ts).
    const result = await callLeadExtraction(openai, model, language, turns, extractionCacheKey(tenantId));

    // This whole function already runs after the HTTP response is sent,
    // so awaiting here costs the visitor nothing — and awaiting means the
    // row is written before the serverless invocation can be frozen.
    // Cache reads and writes are recorded apart from plain input: they
    // are billed differently from it, and they are how anyone can see the
    // caching in lib/lead-extraction.ts is actually working.
    const tokens = result.tokens;
    if (tokens) {
      await recordUsage({
        tenantId,
        sessionId,
        callType: "lead_extraction",
        provider: "openai",
        model,
        tokens,
      });
    }

    // A response that ran out of room is a lost lead with a known cause.
    // Said so, apart from ordinary parse failures, because that is how the
    // 512-token cut-off went unnoticed (docs/extraction-truncation-2026-11-17.md).
    if (result.stopReason === "max_tokens" || result.stopReason === "max_output_tokens") {
      console.error("[lead] extraction cut off at the output limit", {
        sessionId,
        tenantId,
        language,
        limit: LEAD_EXTRACTION_MAX_TOKENS,
        parsed: Boolean(result.extracted),
      });
    }

    if (!result.extracted) {
      console.error("Lead extraction failed:", result.error, "raw response:", result.rawText);
      return;
    }
    const extracted: Partial<ExtractedLead> = result.extracted;
    const transcript = transcriptText(turns);

    // A number in a generated field that is nowhere in the transcript is
    // either invented or reformatted, and a wrong price is worse than a
    // missing one. The prompt asks for these to be carried through
    // unchanged; this is what checks that it happened.
    const guarded = dropUnsupportedNumbers(
      Object.fromEntries(
        GENERATED_LEAD_FIELDS.map((field) => [field, extracted[field] ?? null])
      ),
      transcript
    );
    if (guarded.dropped.length > 0) {
      console.error("[lead] dropped fields with numbers absent from the transcript", {
        sessionId,
        tenantId,
        dropped: guarded.dropped,
      });
      for (const { field } of guarded.dropped) {
        (extracted as Record<string, unknown>)[field] = null;
      }
    }

    // Which language to route this lead to a salesperson in.
    //
    // The model proposes it; the script the visitor actually typed in
    // vetoes it. Script cannot NAME a language - Arabic script covers
    // Persian and Urdu, Cyrillic covers Ukrainian - but it can prove one
    // wrong, and a lead labelled German that is really Arabic goes to the
    // wrong rep and sits there. Judged on the visitor's own messages
    // only, never the assistant's replies and never the tenant settings:
    // someone may write in a language the clinic never configured.
    const visitorLanguage = resolveVisitorLanguage(extracted.visitor_language, visitorMessages);
    if (visitorLanguage.vetoed) {
      console.warn("[lead] visitor language contradicted by script", {
        sessionId,
        tenantId,
        proposed: visitorLanguage.proposed,
        script: visitorLanguage.script,
      });
    }
    // Stored as a canonical code, so routing keys off one value per
    // language rather than on whatever the model happened to call it.
    // The model is asked for an English name and usually gives one, but
    // "Mandarin", "Farsi" and "Brazilian Portuguese" all arrive too, and
    // each would have been its own bucket on the leads filter.
    //
    // An unrecognised name is kept as the model wrote it rather than
    // dropped: an odd label a rep can read beats an empty field.
    extracted.visitor_language = visitorLanguage.language
      ? resolveLanguageCode(visitorLanguage.language) ?? visitorLanguage.language
      : null;

    // Only fields with a real (non-null) value this pass get written —
    // a field the model didn't detect this time shouldn't erase a value
    // that was already saved from an earlier, more complete transcript.
    const qualificationUpdates: Record<string, unknown> = {};
    const qualificationFields = [
      "age",
      "main_concern",
      "priority",
      "duration_of_issue",
      "timeline",
      "travel_country",
      "notes",
      "visitor_language",
    ] as const;
    for (const field of qualificationFields) {
      const value = extracted[field];
      if (value !== null && value !== undefined) {
        qualificationUpdates[field] = value;
      }
    }
    // What they hope to achieve, in their own words, for the rep. Taken
    // from the transcript in code (lib/lead-steps.ts visitorGoal), not
    // from the model: their answer to the understand question, or what
    // they shared unprompted.
    const goal = visitorGoal(turns);
    if (goal) qualificationUpdates.visitor_goal = goal;
    // Where the visit came from, once (upsertLeadProfile keeps the first one stored).
    if (notify.source) qualificationUpdates.source = notify.source;

    // A valid integer 0-100, clamped and rounded — anything else (wrong
    // type, out of range, missing) is treated as "no score this pass"
    // rather than writing a bad value to a constrained column.
    const rawScore = extracted.qualification_score;
    const qualificationScore =
      typeof rawScore === "number" && Number.isFinite(rawScore)
        ? Math.max(0, Math.min(100, Math.round(rawScore)))
        : undefined;

    await upsertLeadProfile(sessionId, tenantId, {
      name: extracted.name ?? undefined,
      contact_info: extracted.contact_info ?? undefined,
      ai_summary: extracted.ai_summary ?? undefined,
      qualification_score: qualificationScore,
      qualification_data: qualificationUpdates,
    });

    // One email to the owner, the first time a contact is captured. Never
    // throws and never delays the chat: this already runs after the reply.
    // Handed to the host on its own (waitUntil, via keepAlive), so the
    // instance is held open until the send has settled; a failure is logged
    // with its reason instead of disappearing (2026-12-29: claimed, no email).
    keepAlive(
      notifyOwnerOfNewLead(sessionId, tenantId, notify).catch((error) => {
        console.error("[lead-email] crashed", { sessionId, tenantId, error: String((error as Error)?.message ?? error).slice(0, 200) });
      }),
      "notifyOwnerOfNewLead"
    );
  } catch (err) {
    console.error("Lead extraction failed:", err);
  }
}

// Writes a degraded turn to degraded_turns, so a fallback can be diagnosed
// without the Vercel logs. After the reply, through keepAlive, and it never
// throws: if the table or the database is down, the log line above is all
// that is left. The tenant is looked up by slug here, best effort.
async function recordDegradedTurn(row: DegradedTurnRow) {
  try {
    let tenantId: string | null = null;
    if (row.slug && row.source === "model") {
      const { data } = await supabaseServer.from("tenants").select("id").eq("slug", row.slug).maybeSingle();
      tenantId = data?.id ?? null;
    }
    const { error } = await supabaseServer.from("degraded_turns").insert({ ...row, tenant_id: tenantId });
    if (error) console.error("[degraded] could not record the turn", error.message);
  } catch (error) {
    console.error("[degraded] could not record the turn", String((error as Error)?.message ?? error).slice(0, 200));
  }
}

/**
 * Serves the reply, or degrades.
 *
 * ── Why this wrapper exists ──────────────────────────────────────────
 * There was no try/catch around any of this. When the Anthropic account
 * ran out of credit, every visitor to every tenant got a bare HTTP 500
 * with an empty body, and the widget showed "Sorry, something went
 * wrong." A clinic's patient hit a hard error because a billing date
 * passed.
 *
 * It will happen again — billing lapses, keys rotate, providers have
 * incidents — so the question is only what the visitor sees when it
 * does. They get the safe fallback, in the language they are writing
 * in, and a 200. The conversation survives; they can carry on, and the
 * next turn may well work.
 *
 * The fallback is chosen from the visitor's own message rather than from
 * stored history on purpose: history may be exactly what failed to load.
 * This path assumes nothing it does not have.
 */
// The work after the reply (extraction, the lead email) runs on waitUntil and is cut off at
// the function's limit; give it room rather than the platform default.
export const maxDuration = 60;

/**
 * The contact form shown instead of the chat (no active plan, past the 20%, a free-tier cap) or at the end
 * of a conversation that reached its message cap. Saves the name and number; never calls a model.
 * Accepted only when the visitor really is in that state, so it cannot be used to fill a dashboard.
 */
async function handleContactForm(input: {
  tenant: NonNullable<Awaited<ReturnType<typeof resolveTenantBySlug>>>;
  tenantId: string;
  sessionId: string;
  contactForm: unknown;
  headers: Headers;
  browserLanguage?: string;
}) {
  const { tenant, tenantId, sessionId } = input;
  const gate = await gateTurn({ tenant, sessionId, visitorMessage: "", headers: input.headers, browserLanguage: input.browserLanguage, readOnly: true });
  if (gate.kind === "proceed") return NextResponse.json({ error: "The chat is available." }, { status: 409 });
  const texts = GATE_TEXTS[gate.language];
  const checked = checkContactForm(input.contactForm);
  if (!checked.ok) return NextResponse.json({ error: texts.invalidPhone, field: checked.field }, { status: 422 });
  const first = (input.contactForm as { message?: unknown }).message;
  const now = new Date();
  if (gate.kind === "cap") {
    // The conversation keeps its lead: add the details to it, and tell the owner as for any lead.
    await saveLockedLead({ tenantId, sessionId, kind: null, now, name: checked.name, contact: checked.phone });
    keepAlive(
      notifyOwnerOfNewLead(sessionId, tenantId, { automated: false, settings: tenant.settings, businessName: tenant.businessName }).catch((error) => {
        console.error("[lead-email] crashed", { sessionId, tenantId, error: String((error as Error)?.message ?? error).slice(0, 200) });
      }),
      "notifyOwnerOfNewLead"
    );
  } else {
    await saveLockedLead({ tenantId, sessionId, kind: "no_access", now, name: checked.name, contact: checked.phone, firstMessage: typeof first === "string" ? first : undefined });
  }
  return NextResponse.json({ reply: texts.thanks, gate: { kind: "done" } });
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid body" }, { status: 400 });
  }

  try {
    return await handleChat(body, req.headers);
  } catch (error) {
    // The database is down: not a model failure, and not the visitor's
    // link. Said loudly and by name, then the same safe fallback.
    if (error instanceof TenantStoreUnavailable) {
      console.error("[chat] DATABASE UNREACHABLE: serving the safe fallback", {
        slug: typeof body.slug === "string" ? body.slug : undefined,
        sessionId: typeof body.sessionId === "string" ? body.sessionId : undefined,
        detail: String((error.detail as { message?: string })?.message ?? error.detail).slice(0, 200),
      });
      keepAlive(recordDegradedTurn(degradedDatabaseTurn(error.detail, body)), "recordDegradedTurn");
      return NextResponse.json({ reply: await degradedReply(body), degraded: true });
    }
    const failure = classifyModelError(error);

    // Loud, and specific about WHICH failure. "Something went wrong" in
    // a log is how an out-of-credit account looked like a code bug for
    // long enough to matter.
    console.error("[chat] degraded to safe fallback", {
      kind: failure.kind,
      status: failure.status,
      retryable: failure.retryable,
      slug: typeof body.slug === "string" ? body.slug : undefined,
      sessionId: typeof body.sessionId === "string" ? body.sessionId : undefined,
      detail: failure.detail,
    });
    keepAlive(recordDegradedTurn(degradedModelTurn(failure, body)), "recordDegradedTurn");

    return NextResponse.json({ reply: await degradedReply(body), degraded: true });
  }
}

/**
 * The fallback, in the visitor's language, with no model call.
 *
 * Every step is optional. A tenant lookup that fails still produces a
 * reply, because this is the path that runs when things are already
 * broken and it cannot have its own failure mode.
 */
async function degradedReply(body: Record<string, unknown>): Promise<string> {
  const message = typeof body.message === "string" ? body.message : "";
  let chatLanguage: string | undefined;
  try {
    const slug = typeof body.slug === "string" ? body.slug.trim() : "";
    if (slug) {
      const tenant = await resolveTenantBySlug(slug);
      chatLanguage = tenant?.settings.chat_language;
    }
  } catch {
    // The tenant's configured language only breaks ties between Latin
    // languages. Without it the visitor's own script still decides.
  }
  return safeFallbackFor(message ? [message] : [], chatLanguage);
}

async function handleChat(body: Record<string, unknown>, requestHeaders: Headers) {
  const { contactForm, browserLanguage, message, photoPath, sessionId, slug, openingMessage, skipCapture, includeSignals, replyModel, extractionModel, fallbackDrill, automated, source } =
    body as {
      /** The no-model contact form: { name, phone, message? } (lib/usage-gate.ts). */
      contactForm?: unknown;
      /** navigator.language of the visitor, to pick the language of the fixed gate text. */
      browserLanguage?: unknown;
      message?: unknown;
      photoPath?: unknown;
      sessionId?: unknown;
      slug?: unknown;
      openingMessage?: unknown;
      /** Smoke-test only. Ignored unless the tenant is a test tenant. */
      skipCapture?: unknown;
      /** Smoke-test only. Ignored unless the tenant is a test tenant. */
      includeSignals?: unknown;
      /** Provider experiment only. Ignored unless the tenant is a test tenant. */
      replyModel?: unknown;
      /** Extraction experiment only. Ignored unless the tenant is a test tenant. */
      extractionModel?: unknown;
      /** A live drill of the reply's fallback chain (testFallbackDrill). Test tenants only. */
      fallbackDrill?: unknown;
      /** Set by every script's chat client. Believed only on a test tenant: no new-lead email. */
      automated?: unknown;
      /** Where the visit came from (lib/lead-source.ts): utm parameters, click ids, referrer host. Stored once. */
      source?: unknown;
    };

  if (typeof slug !== "string" || slug.trim().length === 0) {
    return NextResponse.json({ error: "slug is required" }, { status: 400 });
  }

  const tenant = await resolveTenantBySlug(slug.trim());
  if (!tenant) {
    return NextResponse.json({ error: "Unknown chat link" }, { status: 404 });
  }
  const tenantId = tenant.id;

  if (!isValidSessionId(sessionId)) {
    return NextResponse.json({ error: "sessionId is required" }, { status: 400 });
  }

  const browserLang = typeof browserLanguage === "string" ? browserLanguage.slice(0, 20) : undefined;

  // The contact form of the no-model path (rules in lib/usage-access.ts): saves a locked lead, no model.
  if (contactForm !== undefined) {
    return handleContactForm({ tenant, tenantId, sessionId, contactForm, headers: requestHeaders, browserLanguage: browserLang });
  }

  const trimmedMessage = typeof message === "string" ? message.trim() : "";
  const hasPhoto = typeof photoPath === "string" && photoPath.length > 0;

  if (!trimmedMessage && !hasPhoto) {
    return NextResponse.json({ error: "message or photoPath is required" }, { status: 400 });
  }

  // May this tenant use the model now? Decided before ANY model call, from the database state alone
  // (lib/usage-access.ts): over the plan inside the 20% keeps the chat and locks the lead; past it, or
  // with no active plan, or at a free-tier cap, the visitor gets the contact form and nothing is spent.
  const gate = await gateTurn({ tenant, sessionId, visitorMessage: trimmedMessage, headers: requestHeaders, browserLanguage: browserLang });
  if (gate.kind !== "proceed") {
    const texts = gate.texts;
    const showForm = gate.kind === "form" || !gate.hasContact;
    return NextResponse.json({
      reply: gate.reply,
      gate: { kind: showForm ? "form" : "limit", language: gate.language, texts: { name: texts.name, phone: texts.phone, send: texts.send, thanks: texts.thanks, invalidPhone: texts.invalidPhone } },
    });
  }

  // Combine typed text with a marker noting the photo, so the conversation
  // record and Claude both see the same thing the user "said".
  const userContent = hasPhoto
    ? [trimmedMessage, `[Photo attached: ${photoPath}]`].filter(Boolean).join("\n\n")
    : trimmedMessage;

  // The proactive greeting the visitor was shown on page load. It is
  // deliberately NOT written when the page renders — a stored assistant
  // row would make history non-empty, and conversation metering keys off
  // an empty history, so persisting it early would stop conversations
  // being counted at all. Instead the client sends it back with the first
  // message and it's stored here, alongside that message, once the
  // visitor has actually engaged.
  const greeting =
    typeof openingMessage === "string" && openingMessage.trim().length > 0
      ? openingMessage.trim()
      : null;

  // Started here, with the database work, not after it. The classifier
  // takes ~900ms on its own; run alongside the queries below it costs
  // only whatever it still needs once those are done. Its budget is
  // counted from this moment, so a slow call is abandoned rather than
  // added to what the visitor waits.
  const turnStartedAt = Date.now();
  // How long the classifier took, counted from the start of the turn as
  // its budget is. Reported to test tenants only (testOnlyResponseFields).
  let classifierMs: number | undefined;
  const signalsPromise = (
    trimmedMessage
      ? readVisitorSignals(trimmedMessage, { startedAt: turnStartedAt, meter: { tenantId, sessionId } })
      : Promise.resolve(NO_SIGNALS)
  ).then((result) => {
    classifierMs = Date.now() - turnStartedAt;
    return result;
  });

  const [{ data: history, error: historyError }, relevantContext, knowledgeEntries, { data: leadSoFar }] =
    await Promise.all([
      supabaseServer
        .from("conversations")
        .select("role, content")
        .eq("tenant_id", tenantId)
        .eq("session_id", sessionId)
        .order("created_at", { ascending: true }),
      // Skipping this also skips the OpenAI embedding call it makes,
      // removing a network round trip from the critical path — the
      // visitor is waiting on this request.
      RAG_RETRIEVAL_ENABLED && trimmedMessage
        ? getRelevantContext(trimmedMessage, tenantId, sessionId)
        : Promise.resolve(null),
      getKnowledgeEntries(tenantId),
      // What the lead already holds, from the previous turns' extraction,
      // so the next lead step does not ask for what is known.
      supabaseServer
        .from("lead_profile")
        .select("name, contact_info, qualification_data")
        .eq("tenant_id", tenantId)
        .eq("session_id", sessionId)
        .maybeSingle(),
    ]);

  if (historyError) {
    console.error("Failed to fetch conversation history from Supabase:", historyError);
  }

  const storedMessages: ChatMessage[] = (history ?? []).map((row) => ({
    role: row.role === "assistant" ? "assistant" : "user",
    content: row.content,
  }));

  // On the first turn the greeting isn't in the database yet, so it's
  // prepended here — otherwise the model has no idea it already said
  // hello and opens by greeting the visitor a second time.
  const priorMessages: ChatMessage[] =
    storedMessages.length === 0 && greeting
      ? [{ role: "assistant", content: greeting }]
      : storedMessages;

  // Built per request from this tenant's own identity, so the assistant
  // knows which business it represents and adopts the persona its industry
  // implies. This replaces a hardcoded dental-clinic prompt that gave every
  // tenant the same vertical regardless of what they actually were.
  //
  // The knowledge section then carries both the category list (what the
  // checklist in step 3 tracks coverage against) and the actual verbatim
  // content per category, so the assistant has real facts to draw from
  // instead of inventing generic statements. RAG retrieval (below) answers
  // specific questions in depth; both layer onto the base system prompt.
  const staticParts = [
    buildSystemPrompt({
      businessName: tenant.businessName,
      industry: tenant.industry,
      description: tenant.description,
      settings: tenant.settings,
    }),
  ];

  const knowledgeSection = buildKnowledgeSection(knowledgeEntries);
  if (knowledgeSection) {
    staticParts.push(knowledgeSection);
  }

  // Split into cached and uncached blocks rather than one string.
  //
  // Everything above is stable: the identity block only changes when the
  // owner edits their business details, and the knowledge section only
  // when they edit an entry — neither changes between turns of a
  // conversation, and both are byte-identical across every visitor to the
  // same tenant. Marking the end of it with cache_control means it's
  // charged in full once and read back at a fraction of the price on
  // every subsequent turn inside the cache window.
  //
  // The block text is assembled so the concatenation is byte-for-byte
  // what the single joined string used to be — the leading "\n\n" on the
  // RAG block replaces the separator that .join("\n\n") used to add. The
  // model therefore sees exactly the same prompt as before; only the
  // billing changes.
  const systemBlocks: PromptBlock[] = [
    {
      type: "text",
      text: staticParts.join("\n\n"),
    },
  ];

  if (relevantContext) {
    systemBlocks.push({ type: "text", text: `\n\n${relevantContext.text}` });
  }

  // What has already been offered, and whether the visitor sounds
  // frustrated — recomputed every turn from the transcript, including the
  // message that just arrived.
  //
  // Deliberately appended AFTER the cache_control block above, never
  // inside it. This text changes on every turn, so folding it into the
  // cached prefix would invalidate the cache on every single message and
  // undo the saving that caching exists for.
  // The entries are passed whole rather than concatenated: the state
  // builder selects only the ones matching what the visitor asked for.
  // Handing it the entire catalogue made every conversation look like a
  // multi-visit trip abroad; handing it nothing missed cases the
  // assistant had not happened to describe.
  const turnsWithLatest = [
    ...(history ?? []),
    { role: "user", content: userContent },
  ];

  // Every visitor message so far (factsQueryText), embedded to choose
  // which of the business's own facts this reply is offered
  // (lib/business-facts.ts), so "how much does it cost?" keeps the topic
  // given earlier. Started now, while the classifier is still running,
  // so it adds no wait of its own. A failure means no facts this turn.
  const factsQuery =
    trimmedMessage && knowledgeEntries.some((e) => e.embedding)
      ? generateEmbedding(
          factsQueryText(turnsWithLatest.filter((t) => t.role === "user").map((t) => t.content)),
          tenantId,
          { callType: "facts_query_embedding", sessionId }
        ).catch(() => null)
      : Promise.resolve(null);

  const entriesForState = knowledgeEntries.map((e) => ({
    title: e.title,
    content: e.content,
  }));

  // Hesitation and impatience, read by a model. With image sending
  // gone, nothing the classifier returns decides whether anything is
  // attached - these only shape tone: hesitation stops the assistant
  // re-pitching at someone stepping back, impatience stops it asking
  // another question.
  const signals = await signalsPromise;

  // What this business needs asked before a close, by meaning rather
  // than by English keywords. Measured at 1 of 6 languages before this:
  // an Arabic conversation where the assistant had explained "two
  // visits, four months apart" closed without asking when the visitor
  // could travel.
  // The owner's explicit photo setting decides when set; otherwise the
  // judgement from the material stands (Business page, 2026-12-04).
  const relevantFor = withPhotoSetting(
    relevantDimensions(
      knowledgeEntries.map((e) => e.embedding),
      await getProbeVectors()
    ),
    tenant.settings.ask_for_photo
  );

  // What the visitor has already told us, read by a model rather than by
  // English word matching. Asked ONLY when the conversation is nearing a
  // close and they are not hesitating - the same condition under which
  // coverage is assessed at all - so this is a small fraction of turns
  // rather than a cost on every reply.
  // Hesitation counts only once there is something to step back from:
  // never on the visitor's first message (hesitationApplies).
  const hesitating = hesitationApplies(signals.hesitation, turnsWithLatest);
  const coverageWillBeChecked = isNearingClose(turnsWithLatest) && !hesitating;
  const answeredFor = coverageWillBeChecked
    ? (await readAnsweredDimensions(
        turnsWithLatest.filter((x) => x.role === "user").map((x) => x.content),
        // The assistant's side too, for one key only: whether it has
        // already asked to see the visitor's case. Every other dimension
        // is read from the visitor alone and must stay that way — the
        // assistant explaining that a clinic needs an X-ray is not the
        // visitor saying they will send one.
        turnsWithLatest.filter((x) => x.role === "assistant").map((x) => x.content),
        { tenantId, sessionId }
      )) ?? undefined
    : undefined;

  // A price question gets a concrete next step: see lib/price-next-step.ts.
  // Decided once, here, so the state block and the check after the reply
  // cannot disagree. Whether the step asks to SEE the case comes from this
  // business's own material (the "photos" coverage dimension), never from
  // an industry.
  const earlyCollected = collectedItems(turnsWithLatest, {
    name: Boolean(leadSoFar?.name),
    contact: Boolean(leadSoFar?.contact_info) || hasContactDetails(turnsWithLatest),
    photoSent: hasPhoto || turnsWithLatest.some((t) => t.role === "user" && t.content.includes("[Photo attached:")),
  });
  // What to ask this visitor to send, in the owner's own words: the row
  // whose service the conversation names, else the default row, else a
  // neutral sentence (lib/photo-request.ts). No model call.
  const photoPick = pickPhotoAsk(
    tenant.settings.photo_requests,
    turnsWithLatest.filter((t) => t.role === "user").map((t) => t.content),
    turnsWithLatest.filter((t) => t.role === "assistant").map((t) => t.content)
  );
  const photoAsk = photoPick.ask;
  // The same words in the other languages, made when the owner saved (lib/photo-request-i18n.ts).
  const photoAskT = photoPick.translations;
  const priceStep = decidePriceStep({
    asksAboutPrice: signals.asks_about_price,
    hesitating,
    contactKnown: hasContactDetails(turnsWithLatest),
    caseSeen: turnsWithLatest.some((t) => t.role === "user" && t.content.includes("[Photo attached:")),
    seeingTheCaseApplies: relevantFor.has("photos"),
    needKnown: earlyCollected.includes("understand"),
    nameKnown: earlyCollected.includes("name"),
  });

  // The next lead detail to ask for, decided here (lib/lead-steps.ts):
  // name, timing, contact, photo, as this business's own material needs
  // them. A passive visitor on 2026-11-29 was never asked for any of it.
  const attachmentsSoFar = (leadSoFar?.qualification_data as { attachments?: unknown } | null)?.attachments;
  const leadStep = nextLeadStep({
    history: turnsWithLatest,
    required: requiredLeadItems(relevantFor),
    known: {
      name: Boolean(leadSoFar?.name),
      contact: Boolean(leadSoFar?.contact_info) || hasContactDetails(turnsWithLatest),
      contactText: leadSoFar?.contact_info ?? null,
      photoSent: hasPhoto || (Array.isArray(attachmentsSoFar) && attachmentsSoFar.length > 0),
    },
    hesitating,
    hesitationRepeated: hesitating && detectHesitation(turnsWithLatest).occurrences > 1,
    impatient: signals.impatience,
    priceStepDue: priceStep.kind !== "none",
  });

  // The business's own facts for this turn: only when the visitor asked
  // something (the capture gate's reading), is not stepping back, and has
  // not yet given contact details. Most turns get none.
  const businessFacts =
    shouldJudge(signals) && !hesitating && !hasContactDetails(turnsWithLatest)
      ? selectBusinessFacts(
          await factsQuery,
          knowledgeEntries.map((e) => ({ content: e.content, embedding: e.embedding, title: e.title, category: e.category })),
          (history ?? []).filter((t) => t.role === "assistant").map((t) => t.content).join("\n")
        )
      : [];

  // They have just told us about their situation: reflect it back.
  const reflection = reflectionDue(turnsWithLatest);
  // Until the next step is stated, every reply ends on something they can answer.
  const knownSoFar = {
    name: Boolean(leadSoFar?.name),
    contact: Boolean(leadSoFar?.contact_info) || hasContactDetails(turnsWithLatest),
    photoSent: hasPhoto || turnsWithLatest.some((t) => t.role === "user" && t.content.includes("[Photo attached:")),
  };
  const collected = collectedItems(turnsWithLatest, knownSoFar);
  // When the team may be named this turn (lib/team-mentions.ts): a hand-off
  // when the visitor asked for something the business may not answer (the
  // answer-gap gate, shouldJudge, on the classifier already read this turn)
  // and not already twice; the closing next step.
  const teamAllowed = {
    handoff:
      shouldJudge(signals) &&
      handoffsSoFar(turnsWithLatest.filter((t) => t.role === "assistant").map((t) => t.content)) < MAX_HANDOFF_REPLIES,
    closing: leadStep?.item === "next" || priceStep.kind === "quote_follows",
  };
  const leads = mustLead({
    step: leadStep,
    history: turnsWithLatest,
    hesitationRepeated: hesitating && detectHesitation(turnsWithLatest).occurrences > 1,
    impatient: signals.impatience,
    priceStepDue: priceStep.kind !== "none",
  });
  const stateBlock = buildConversationStateBlock(
    turnsWithLatest,
    entriesForState,
    signals,
    relevantFor,
    answeredFor,
    priceStep,
    businessFacts,
    leadStep,
    reflection,
    leads && leadStep === null,
    collected,
    teamAllowed,
    photoAsk
  );
  if (stateBlock) {
    // Fenced so a verbatim echo is detectable exactly rather than by
    // resemblance. The model reproduced this entire block into a reply
    // once; the fence means the guard downstream need not guess.
    systemBlocks.push({
      type: "text",
      text: [
        "",
        "",
        INTERNAL_STATE_OPEN,
        stateBlock,
        INTERNAL_STATE_CLOSE,
      ].join("\n"),
    });
  }

  const replyMessages: ChatMessage[] = [...priorMessages, { role: "user", content: userContent }];

  // Which model writes the reply: OPENAI_STACK.reply, or on a test tenant
  // the provider experiment's choice (testReplyModel is null for every
  // real tenant whatever the request says).
  const experimentModel = testReplyModel(replyModel, tenant.settings) ?? OPENAI_STACK.reply;
  // Retry, then the other OpenAI model, then the safe fallback: an
  // error thrown from here reaches handleChat's catch, which serves it.
  const request = toOpenAIReplyRequest(systemBlocks, replyMessages);
  // The live drill (test tenants only): a 1 ms timeout on the first
  // attempt, or models that do not exist, so the chain can be watched
  // doing its job on the deployed route.
  const drill = testFallbackDrill(fallbackDrill, tenant.settings);
  const chain = replyModelChain(experimentModel).map((m, i) =>
    drill === "fallback" || (drill === "second" && i === 0) ? "gpt-drill-no-such-model" : m
  );
  let attemptNo = 0;
  const { value: generated, model: answeredBy, attempts } = await withOpenAIFallback(chain, (model) =>
    openAIReply(openai, model, request, tenantId, drill === "retry" && attemptNo++ === 0 ? 1 : undefined)
  );
  // The reply's attempts through the fallback chain, for test tenants.
  const replyAttempts: unknown[] = attempts;
  if (attempts.length > 1) {
    console.warn("[chat] reply needed more than one attempt", { sessionId, answeredBy, attempts });
  }
  if (generated.tokens) {
    void recordUsage({
      tenantId,
      sessionId,
      callType: "chat_reply",
      provider: "openai",
      model: answeredBy,
      tokens: generated.tokens,
    });
  }
  if (generated.refused) {
    return NextResponse.json(
      { error: "The assistant declined to respond to that message." },
      { status: 422 }
    );
  }
  const rawReply = generated.text;

  // The single gate. Everything below — the HTTP response, the stored
  // transcript, the lead extractor — reads one value and nothing else, so
  // this is the only place internal content could escape, and it does not
  // get past here.
  // Checked against the instruction text actually sent this turn, not
  // only against a list of known phrases. The list is written by hand and
  // went stale the moment a section was added after it; this cannot.
  // The knowledge base is deliberately NOT included — repeating its
  // facts to the visitor is the assistant's job.
  const injected = [BEHAVIOUR_PROMPT, stateBlock ?? ""];
  const cleaned = stripInternalState(rawReply, injected);
  if (cleaned !== rawReply) {
    console.error("[chat] internal state in model output", {
      sessionId,
      tenantId,
      discarded: cleaned === null,
      sample: rawReply.slice(0, 200),
    });
  }

  // Answered in the language the visitor is writing in. An English
  // apology to someone who has written only Arabic reads as broken
  // software, and it is the one reply we are certain they will see.
  const visitorSoFar = [
    ...(history ?? []).filter((row) => row.role === "user").map((row) => row.content),
    userContent,
  ];
  const fallback = safeFallbackFor(visitorSoFar, tenant.settings.chat_language);

  const singleQuestion = cleaned === null ? null : enforceSingleQuestion(stripMarkup(cleaned));
  // A question for something they already gave is dropped (timing only),
  // and so is a question the assistant already asked and they replied to.
  // What is left still ends on a next step: ensureLeadStep and ensureLeads
  // follow, as for any reply with no question.
  const timingKept = singleQuestion === null ? null : withoutReaskedItems(singleQuestion, collected);
  // Asks that are closed are not made, in any sentence: the number once it
  // was refused, in the first reply and while a price question is answered
  // (the number comes later, one ask at a time), and the photo once it was
  // put off, unless the visitor brings it up (docs/conversation-spec.md R1,
  // R9, R12). Our own fixed lines are added after this.
  const refusedNumber = numberRefused(turnsWithLatest);
  const firstReply = turnsWithLatest.filter((t) => t.role === "user").length < 2;
  const priceFirst = priceStep.kind === "case_and_contact" || priceStep.kind === "details_and_contact";
  const photoClosed = photoPutOff(turnsWithLatest) && !ASKS.photo.test(userContent);
  const closedAsks =
    timingKept === null
      ? null
      : (() => {
          let r = timingKept;
          if (refusedNumber || firstReply || priceFirst) r = withoutContactAsks(r);
          // The first reply asks nothing personal: the name goes too (the price
          // answer may ask it as its light question), and what is left still
          // ends on a light question that is not personal.
          if (firstReply && !priceFirst) {
            r = withoutNameAsks(r);
            r = ensureHelpQuestion(r, { visitorMessages: [...(history ?? []).filter((row) => row.role === "user").map((row) => row.content), userContent], chatLanguage: tenant.settings.chat_language }).reply;
          }
          if (photoClosed) r = withoutPhotoMentions(r);
          return r;
        })();
  const repeats = closedAsks === null ? null : withoutRepeatedQuestion(closedAsks, turnsWithLatest, leadStep);
  // The team is named only for a hand-off and the closing step; elsewhere
  // it is "we" or the sentence goes. What is left still ends on a next step
  // (ensureLeadStep, ensureLeads follow).
  // A statement an earlier reply already made is not made again (the
  // two-visit process twice, "we'd need to see your case" four times, Nana,
  // 2026-12-18); questions, asks, numbers and fixed sentences stay.
  const statements = repeats === null ? null : withoutRepeatedStatements(repeats.reply, turnsWithLatest);
  const teamChecked = statements === null ? null : withoutTeamMentions(statements.reply, teamAllowed);
  // The contact comes before the photo, and the photo is asked for as a
  // photo (Soma, 2026-12-20; Nana, 2026-12-18): an early ask goes and the
  // contact step takes its place; a document-only ask becomes the fixed
  // photo sentence.
  const requiredItems = requiredLeadItems(relevantFor);
  const photoShaped =
    teamChecked === null
      ? null
      : shapePhotoAsk(teamChecked.reply, {
          contactOpen: contactOpen(turnsWithLatest, { contact: collected.includes("contact") }, requiredItems),
          offered: visitorOfferedPhoto(turnsWithLatest),
          photoRequired: requiredItems.includes("photo"),
          visitorMessages: [...(history ?? []).filter((row) => row.role === "user").map((row) => row.content), userContent],
          chatLanguage: tenant.settings.chat_language,
          photoAsk,
          photoAskT,
        });
  const shaped = photoShaped === null ? null : withoutPhotoFine(photoShaped.reply); // drops "A photo is fine." after an ask that names photos
  // An early photo ask removed on a turn with no step of its own: the
  // number is the step.
  const effectiveStep: LeadStep =
    priceFirst && "follow" in priceStep && priceStep.follow === "name"
      ? { item: "name", disengaging: false }
      : priceFirst
        ? leadStep
        : photoShaped?.needContact && (leadStep === null || leadStep.item === "photo") && !refusedNumber
          ? { item: "contact", disengaging: false }
          : leadStep;

  // The price step, if the reply to a price question left it out. Our own
  // fixed sentence, so it is added before the leak check below rather
  // than after it: everything served still passes through that check.
  const priced =
    shaped === null
      ? null
      : ensurePriceStep(shaped, priceStep, {
          impatient: signals.impatience,
          visitorMessages: visitorSoFar,
          chatLanguage: tenant.settings.chat_language,
        });
  if (priced && priced.outcome !== "not_needed" && priced.outcome !== "model_gave_step") {
    console.warn("[price] reply to a price question had no next step", {
      sessionId,
      tenantId,
      outcome: priced.outcome,
      step: priceStep.kind,
    });
  }

  // The lead step, if the reply left it out: our own fixed sentence, in
  // the visitor's language, before the leak check like the price step.
  // A price question with the number in: the quote goes to the number they
  // gave, then a next step (lib/quote-sent.ts).
  const quoted =
    priced === null
      ? null
      : ensureQuoteSent(priced.reply, priceStep, {
          impatient: signals.impatience,
          visitorMessages: visitorSoFar,
          chatLanguage: tenant.settings.chat_language,
          photoAsk,
          photoAskT,
        });
  const led = quoted === null ? null : ensureLeadStep(quoted.reply, effectiveStep, {
    visitorMessages: visitorSoFar,
    chatLanguage: tenant.settings.chat_language,
    previousReply: [...(history ?? [])].reverse().find((row) => row.role === "assistant")?.content,
    photoAsk,
    photoAskT,
  });
  if (led && led.outcome !== "not_needed" && led.outcome !== "model_asked") {
    console.warn("[lead] reply did not ask the lead step", { sessionId, tenantId, item: leadStep?.item, outcome: led.outcome });
  }

  // Every reply leads until the close, and the name is not in every reply.
  const previousReplies = (history ?? []).filter((row) => row.role === "assistant").map((row) => row.content);
  // The photo asked for and not sent: where to send it (Business page WhatsApp, if set).
  const sentTo =
    led === null || !photoDeferred(turnsWithLatest)
      ? null
      : ensureWhatsapp(led.reply, tenant.settings.contact?.whatsapp, { visitorMessages: visitorSoFar, chatLanguage: tenant.settings.chat_language, previousReplies });
  const reachedUs =
    led === null || !refusedNumber
      ? null
      : ensureReachUs(sentTo?.reply ?? led.reply, tenant.settings.contact?.whatsapp, { visitorMessages: visitorSoFar, chatLanguage: tenant.settings.chat_language, previousReplies });
  const beforeLeads = reachedUs?.reply ?? sentTo?.reply ?? led?.reply ?? "";
  const ledOn =
    led === null || !(leads || (statements !== null && statements.dropped.length > 0 && !statesNextStep(beforeLeads) && leadStep?.item !== "next" && leadStep?.item !== "wind_down"))
      ? null
      : ensureLeads(beforeLeads, { visitorMessages: visitorSoFar, chatLanguage: tenant.settings.chat_language, previousReplies });
  // A second step back: no question, but the door is left open.
  const door =
    led !== null && hesitating && detectHesitation(turnsWithLatest).occurrences > 1
      ? ensureHesitationDoor(ledOn?.reply ?? beforeLeads, { visitorMessages: visitorSoFar, chatLanguage: tenant.settings.chat_language })
      : null;
  const name = knownName(turnsWithLatest, leadSoFar?.name);
  const named = led === null || !name ? null : dropName(door?.reply ?? ledOn?.reply ?? beforeLeads, name, previousReplies);
  // The WhatsApp instruction once in a reply, whatever wrote it.
  const candidate = led === null ? fallback : onceWhatsapp(named?.reply ?? door?.reply ?? ledOn?.reply ?? beforeLeads) || fallback;

  // Belt and braces: whatever happened above, nothing internal is served.
  //
  // Logged, unlike before. This branch was silent, so a reply discarded
  // here left no trace at all and the only evidence was a visitor being
  // apologised to twice in a row.
  const leaked = containsInternalState(candidate, injected);
  if (leaked) {
    console.error("[chat] internal state survived cleaning", {
      sessionId,
      tenantId,
      sample: candidate.slice(0, 200),
    });
  }
  const reply = leaked ? fallback : candidate;

  // Figures the reply states that the business never did. WATCHING ONLY:
  // nothing is changed or withheld on the strength of it yet.
  //
  // On this path a false positive would cost a whole visible message, not
  // a hidden field, so the rate and the shape of what it catches are
  // measured before anything acts on it. The log separates the two cases
  // that want opposite answers — a price nobody quoted, versus the same
  // figure rewritten ("5,000" as "5.000", "two visits" as "2 visits").
  const figureSource = [
    knowledgeEntries.map((e) => `${e.title} ${e.content}`).join(" "),
    (history ?? []).map((row) => row.content).join(" "),
    userContent,
  ].join(" ");
  const untraced = untracedFigures(reply, figureSource);
  if (untraced.length > 0) {
    console.warn("[chat] figures with no source", {
      sessionId,
      tenantId,
      figures: untraced,
    });
  }



  // Written in order: the greeting (first turn only) precedes the
  // visitor's message so the stored transcript reads the way the
  // conversation actually happened.
  //
  // Each row gets its own timestamp, a millisecond apart. They used to
  // share the insert's now(), so every row tied with the others from its
  // turn, and history is read ORDER BY created_at: Postgres does not
  // promise an order among ties. That was a latent risk to the chat
  // history itself, and it would break lead extraction's cache, which
  // needs the transcript to come back byte for byte the same every time.
  const writtenAt = Date.now();
  const rowsToInsert = [
    ...((history ?? []).length === 0 && greeting
      ? [{ tenant_id: tenantId, session_id: sessionId, role: "assistant", content: greeting }]
      : []),
    { tenant_id: tenantId, session_id: sessionId, role: "user", content: userContent },
    {
      tenant_id: tenantId,
      session_id: sessionId,
      role: "assistant",
      content: reply,
    },
  ].map((row, i) => ({ ...row, created_at: new Date(writtenAt + i).toISOString() }));

  const { data: inserted, error } = await supabaseServer.from("conversations").insert(rowsToInsert).select("id, role");

  if (error) {
    console.error("Failed to save conversation to Supabase:", error);
  }

  // What decided this reply, on its own row, so a conversation can be
  // diagnosed from storage instead of reconstructed (2026-11-29: the
  // classifier's answers and the state blocks were stored nowhere).
  // Written apart from the insert and best effort: without the meta
  // column (migration 20261129000000) the turn is still saved.
  const assistantRowId = (inserted ?? []).filter((r) => r.role === "assistant").pop()?.id;
  if (assistantRowId) {
    const meta = {
      signals,
      classifierMs,
      hesitating,
      leadStep,
      leadStepOutcome: led?.outcome ?? "not_needed",
      priceStep: priceStep.kind,
      priceStepOutcome: priced?.outcome ?? "not_needed",
      ...(reflection ? { reflection: reflects(reply, reflection) ? "reflected" : "not_reflected" } : {}),
      ...(ledOn ? { leadsOutcome: ledOn.outcome } : {}),
      ...(sentTo ? { whatsappOutcome: sentTo.outcome } : {}),
      // Asked again although given: recorded. The timing question is
      // dropped from the reply first (withoutReaskedTiming), and noted.
      ...(timingKept !== singleQuestion ? { reaskDropped: true } : {}),
      ...(repeats && repeats.dropped.length ? { repeatedQuestionDropped: repeats.dropped } : {}),
      // The owner's photo request had no stored translation for this visitor's language, so the
      // fixed sentence carries the owner's own words (re-save the Business page to translate).
      ...(photoTranslationMissing(reply, { source: photoPick.source, ask: photoAsk, translations: photoAskT, visitorMessages: visitorSoFar, chatLanguage: tenant.settings.chat_language })
        ? { photoAskTranslation: "missing" }
        : {}),
      ...(photoShaped && (photoShaped.dropped.length || photoShaped.replaced.length)
        ? { photoAskShaped: { dropped: photoShaped.dropped, replaced: photoShaped.replaced } }
        : {}),
      ...(statements && statements.dropped.length ? { repeatedStatementsDropped: statements.dropped } : {}),
      ...(teamChecked && (teamChecked.dropped.length || teamChecked.rewritten.length)
        ? { teamMentions: { dropped: teamChecked.dropped, rewritten: teamChecked.rewritten } }
        : {}),
      ...(teamAllowed.handoff ? { teamHandoffAllowed: true } : {}),
      ...(reasked(reply, collected).length ? { reasked: reasked(reply, collected) } : {}),
      ...(named?.dropped ? { nameDropped: true } : {}),
      // Who started this conversation (a hash of the address), counted for the per-visitor daily cap.
      ...(gate.visitorKey && !(history ?? []).some((row) => row.role === "user") ? { visitor: gate.visitorKey } : {}),
      // Where the visit came from, on the first turn of the conversation.
      ...(parseLeadSource(source) && !(history ?? []).some((row) => row.role === "user") ? { source: parseLeadSource(source) } : {}),
      businessFacts: businessFacts.length,
      replyModel: experimentModel,
      replyAttempts: replyAttempts.length,
    };
    const { error: metaError } = await supabaseServer.from("conversations").update({ meta }).eq("id", assistantRowId);
    if (metaError && !warnedAboutMeta) {
      warnedAboutMeta = true;
      console.warn("[chat] could not record turn meta (is migration 20261129000000 applied?):", metaError.message);
    }
  }

  if (hasPhoto) {
    await recordAttachment(sessionId, tenantId, photoPath);
  }

  // Meter this session as one conversation. `history.length === 0` means
  // it's the visitor's first message, but that check is only an
  // optimisation to skip an RPC on later turns — the real guarantee is
  // the unique (tenant_id, session_id) constraint inside the function, so
  // two simultaneous first messages still count once.
  //
  // Not awaited, and never allowed to throw: metering is a billing
  // concern, and a visitor must not wait on it or see a conversation fail
  // because of it. Worst case is an undercount, which is the right way to
  // be wrong.
  if ((history ?? []).length === 0) {
    keepAlive(recordConversationStart(tenantId, sessionId), "recordConversationStart");
  }

  // Did the business have an answer for what they just asked?
  //
  // After the reply, like the extractor, and for the same reason: the
  // visitor is not waiting on it and must never be. Nothing it decides
  // changes the reply they just got — it writes a row an owner reads
  // later.
  //
  // Gated on the classifier result already computed above for this
  // turn, so the gate itself costs one extra key on a call that was
  // always going to happen rather than a call of its own.
  //
  // The question-mark gate this replaces caught 0 of 57 real visitor
  // messages. See shouldJudge for the measurement behind the OR.
  //
  // Measured cost when it does run: $0.0182 for the first request of a
  // tenant's cache window and $0.0019 for each after it, against 1.6
  // requests per conversation on real traffic — about +26% on a 7.69c
  // conversation. See scripts/report-cost-per-conversation.ts.
  //
  // The smoke test asks to skip it, and is listened to only on a test
  // tenant — see shouldSkipCapture for why a real tenant ignores it.
  if (
    trimmedMessage &&
    shouldJudge(signals) &&
    !shouldSkipCapture(skipCapture, tenant.settings)
  ) {
    keepAlive(
      captureIfUnanswered({
        supabase: supabaseServer,
        openai,
        tenantId,
        sessionId,
        question: trimmedMessage,
        // EXACTLY what the reply was given about this business, which
        // is the knowledge base plus the facts from settings.
        //
        // The settings half is not optional politeness. Without it the
        // judge sees no opening hours, no location, no service area, no
        // currency and no contact details — so a business that filled
        // those fields in gets told on its dashboard that customers
        // asked about its opening hours and it has no answer, for a
        // question the assistant answered correctly. That is the false
        // gap this whole feature exists to avoid, arriving through the
        // one door nobody checked.
        //
        // The whole knowledge base too, not what retrieval picked: a
        // question answered by an entry retrieval MISSED is our bug,
        // not the owner's.
        knowledge: [
          businessFactsForJudge({
            businessName: tenant.businessName,
            industry: tenant.industry,
            description: tenant.description,
            settings: tenant.settings,
          }),
          ...knowledgeEntries.map((e) => ({ title: e.title, content: e.content })),
        ],
        teamLanguage: leadLanguage(tenant.settings),
        // The script, read off the text itself — free, and it cannot be
        // wrong in the way a model naming the language can. Shown on
        // the dashboard row so an owner can see that the people asking
        // about price are all writing in Arabic.
        script: detectScript([trimmedMessage]),
      }),
      "captureIfUnanswered"
    );
  }

  // The lead, read from the whole conversation, on EVERY visitor turn.
  //
  // It used to skip turns, to save money, and a conversation that ended on
  // a skipped turn lost what that turn said: a name on its own, a local
  // number written in groups, a number in Arabic-Indic digits. 4 of the
  // last 10 real conversations ended that way. There is no gate here now,
  // on purpose: scripts/test-lead-extraction.ts fails if one comes back.
  // The cost is paid by caching the transcript turn by turn — see
  // lib/lead-extraction.ts.
  //
  // After the reply has gone out, so it never delays it, but through
  // keepAlive() rather than dropped on the floor: the response returning
  // used to kill it on the last turn, the one carrying the name and the
  // number. Built from the history already fetched plus this turn, so it
  // needs no other database read.
  //
  // The visitor's own messages, never the assistant's replies: the
  // language to route the lead on is the one they wrote in.
  const visitorMessages = [
    ...(history ?? []).filter((row) => row.role === "user").map((row) => row.content),
    userContent,
  ];
  keepAlive(
    extractAndSaveLead(
      sessionId,
      tenantId,
      extractionTurns(history ?? [], greeting, userContent, reply),
      leadLanguage(tenant.settings),
      visitorMessages,
      // null on every real tenant: see testExtractionModel.
      testExtractionModel(extractionModel, tenant.settings) ?? OPENAI_STACK.extraction,
      {
        automated: isAutomatedRun(automated, tenant.settings),
        settings: tenant.settings,
        businessName: tenant.businessName,
        source: parseLeadSource(source),
      }
    ),
    "extractAndSaveLead"
  );

  // The classifier's verdict, for the smoke test, and only ever on a test
  // tenant. See testOnlyResponseFields: on a real tenant this adds
  // nothing whatever the request asks for.
  return NextResponse.json({
    reply,
    ...testOnlyResponseFields(includeSignals, tenant.settings, signals, signalsAvailable(signals), { priceStep: priced?.outcome ?? "not_needed", businessFacts, classifierMs, replyAttempts, leadStep: leadStep?.item ?? null, leadStepOutcome: led?.outcome ?? "not_needed" }),
  });
}

// Appends the photo's storage path to this session's lead_profile row via
// the shared upsert helper, creating the row first if one doesn't exist.
async function recordAttachment(sessionId: string, tenantId: string, photoPath: string) {
  const existing = await getLeadProfile(sessionId, tenantId);
  const qualificationData = existing?.qualification_data ?? {};
  const attachments = Array.isArray(qualificationData.attachments)
    ? (qualificationData.attachments as string[])
    : [];

  await upsertLeadProfile(sessionId, tenantId, {
    qualification_data: { attachments: [...attachments, photoPath] },
  });
}
