// Browser-side bookkeeping for the chat page: where the visit came from, and the
// once-per-conversation "Lead" event. Everything here is best effort: storage or the
// pixel being unavailable never breaks the chat.

import { carriesContactNumber, leadEventId } from "./meta-pixel";
import { parseLeadSource, sourceFromSearch, type LeadSource } from "./lead-source";

const sourceKey = (slug: string) => `nx.chat.source.${slug}`;
const leadKey = (sessionId: string) => `nx.pixel.lead.${sessionId}`;

type StoredSource = { sessionId: string; source: LeadSource };

/** The source stored for THIS session, or undefined. */
export function readSourceFor(slug: string, sessionId: string): LeadSource | undefined {
  try {
    const raw = window.localStorage.getItem(sourceKey(slug));
    if (!raw) return undefined;
    const stored = JSON.parse(raw) as StoredSource;
    return stored.sessionId === sessionId ? parseLeadSource(stored.source) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The source of a session that starts now: read from the address and the referrer, and
 * stored with the session id so a refresh or a resumed conversation keeps the first one.
 */
export function captureSource(slug: string, sessionId: string): LeadSource | undefined {
  let source: LeadSource | undefined;
  try {
    source = parseLeadSource(sourceFromSearch(window.location.search, document.referrer, window.location.hostname));
    window.localStorage.setItem(sourceKey(slug), JSON.stringify({ sessionId, source: source ?? {} }));
  } catch {
    // ignored on purpose
  }
  return source;
}

/** Ties an already-known source to a new session (a new chat from the same visit). */
export function rememberSource(slug: string, sessionId: string, source: LeadSource | undefined): void {
  try {
    window.localStorage.setItem(sourceKey(slug), JSON.stringify({ sessionId, source: source ?? {} }));
  } catch {
    // ignored on purpose
  }
}

type Fbq = (command: string, event: string, data?: Record<string, unknown>, options?: { eventID: string }) => void;

/** True once the Lead event has been sent (or must not be sent) for this conversation. */
function leadDone(sessionId: string): boolean {
  try {
    return window.localStorage.getItem(leadKey(sessionId)) === "1";
  } catch {
    return false;
  }
}

function markLeadDone(sessionId: string) {
  try {
    window.localStorage.setItem(leadKey(sessionId), "1");
  } catch {
    // ignored on purpose
  }
}

/** A resumed conversation that already holds a number has had its lead: no event on this visit. */
export function noteExistingLead(sessionId: string, visitorMessages: string[]) {
  if (visitorMessages.some(carriesContactNumber)) markLeadDone(sessionId);
}

/**
 * Sends "Lead" once per conversation, when a message first carries a contact number.
 * Does nothing without an active pixel. Returns whether it fired.
 */
export function trackLeadOnce(pixelId: string | undefined, sessionId: string, message: string): boolean {
  if (!pixelId || !carriesContactNumber(message) || leadDone(sessionId)) return false;
  const fbq = (window as unknown as { fbq?: Fbq }).fbq;
  if (typeof fbq !== "function") return false;
  try {
    fbq("track", "Lead", {}, { eventID: leadEventId(sessionId) });
  } catch {
    return false;
  }
  markLeadDone(sessionId);
  return true;
}
