// The chat reply, on OpenAI.
//
// Every reply since 2026-11-20 (Sonnet before; the Anthropic SDK was
// removed on 2026-11-27). The model is OPENAI_STACK.reply in
// lib/test-tenant.ts, tried through withOpenAIFallback
// (lib/openai-fallback.ts): retry, then the other OpenAI model, then the
// safe fallback sentence.
//
// ── How the request is built ─────────────────────────────────────────
//   first system block  -> instructions: the tenant's static prompt and
//                          knowledge, the same text every turn.
//   later system blocks -> ONE developer message at the END of input,
//                          after the conversation: the retrieved context
//                          and the per-turn state block, joined with no
//                          separator (they carry their own leading
//                          "\n\n", see route.ts), trimmed.
//   messages            -> input, same roles, same text
//   caching             -> automatic: OpenAI caches the longest identical
//                          prefix above 1,024 tokens, and it reads a
//                          prefix only when that text is the same. With
//                          the changing text at the very end, the static
//                          prompt and the history before the new message
//                          are read every turn (measured 2026-12-22:
//                          11 of 12 calls hit, against 1 of 12 when the
//                          state block sat inside the instructions;
//                          docs/cache-experiment-2026-12-22.md).
//                          prompt_cache_key keeps one tenant's requests
//                          together.
//   reasoning effort    -> "none": reasoning tokens would be billed as
//                          output, and the reply was measured without.
//   max_output_tokens   -> 1024
//   refusal             -> a refusal content part, mapped to a 422
//   store               -> false: a visitor's conversation is not kept
//                          at OpenAI beyond serving the request.

import type OpenAI from "openai";
import type { TokenCounts } from "./ai-pricing";

export type OpenAIReplyRequest = {
  instructions: string;
  input: { role: "user" | "assistant" | "developer"; content: string }[];
};

/**
 * The reply's own request shapes: the system prompt as blocks (joined in
 * order), and the conversation as plain-text messages. Our types since
 * the Anthropic SDK was removed (2026-11-27); the shapes are unchanged.
 */
export type PromptBlock = { type: "text"; text: string };
export type ChatMessage = { role: string; content: string | unknown[] };

/** The reply request, as the Responses API takes it. Pure. */
export function toOpenAIReplyRequest(
  systemBlocks: PromptBlock[],
  messages: ChatMessage[]
): OpenAIReplyRequest {
  const tail = systemBlocks.slice(1).map((b) => b.text).join("").trim();
  return {
    instructions: systemBlocks[0]?.text ?? "",
    input: [...messages.map((m): { role: "user" | "assistant"; content: string } => {
      if (typeof m.content !== "string") {
        // Every message the route builds is plain text. A content-block
        // message here would mean something changed upstream, and
        // silently dropping part of it would be worse than failing.
        throw new Error("reply-openai: only plain-text messages are mapped");
      }
      if (m.role !== "user" && m.role !== "assistant") {
        // The route never builds a mid-conversation system message; one
        // arriving here has no counterpart in this mapping.
        throw new Error(`reply-openai: unmapped role "${m.role}"`);
      }
      return { role: m.role, content: m.content };
    }), ...(tail ? [{ role: "developer" as const, content: tail }] : [])],
  };
}

/**
 * OpenAI usage as our token columns.
 *
 * input_tokens INCLUDES cache reads and cache writes (OpenAI prompt
 * caching guide), so plain input is what is left after both. Reasoning
 * tokens are already inside output_tokens and billed as output.
 */
export function openAIUsageToTokens(usage: {
  input_tokens: number;
  output_tokens: number;
  input_tokens_details?: { cached_tokens?: number; cache_write_tokens?: number } | null;
}): TokenCounts {
  const read = usage.input_tokens_details?.cached_tokens ?? 0;
  const write = usage.input_tokens_details?.cache_write_tokens ?? 0;
  return {
    inputTokens: Math.max(0, usage.input_tokens - read - write),
    outputTokens: usage.output_tokens,
    cacheReadInputTokens: read,
    cacheWriteInputTokens: write,
  };
}

export type OpenAIReply = { text: string; refused: boolean; tokens: TokenCounts | null };

/**
 * The reply models in the order they are tried: the chosen one, then the
 * other. OpenAI only, by decision: no Claude model is ever a fallback.
 */
export const REPLY_MODELS = ["gpt-6.1-terra", "gpt-6-luna"] as const;
export function replyModelChain(primary: (typeof REPLY_MODELS)[number]): string[] {
  return [primary, ...REPLY_MODELS.filter((m) => m !== primary)];
}

/** One reply. The client is passed in so this file loads no SDK client. */
export async function openAIReply(
  client: OpenAI,
  model: string,
  request: OpenAIReplyRequest,
  cacheKey: string,
  /** A per-request timeout. Only the fallback drill sets it (1 ms). */
  timeoutMs?: number
): Promise<OpenAIReply> {
  // maxRetries 0: retrying is withOpenAIFallback's job (lib/openai-fallback.ts),
  // so the policy is one visible thing rather than the SDK's two silent
  // retries plus ours.
  const response = await client.responses.create(
    {
      model,
      instructions: request.instructions,
      input: request.input,
      max_output_tokens: 1024,
      reasoning: { effort: "none" },
      prompt_cache_key: cacheKey,
      store: false,
    },
    { maxRetries: 0, ...(timeoutMs !== undefined && { timeout: timeoutMs }) }
  );

  let refused = false;
  for (const item of response.output ?? []) {
    if (item.type === "message") {
      for (const part of item.content) if (part.type === "refusal") refused = true;
    }
  }
  return {
    text: response.output_text ?? "",
    refused,
    tokens: response.usage ? openAIUsageToTokens(response.usage) : null,
  };
}
