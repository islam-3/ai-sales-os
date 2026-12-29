// Where a lead came from.
//
// On the first page load of a chat session the page reads the campaign
// parameters (utm_source, utm_medium, utm_campaign, utm_content, utm_term,
// fbclid, gclid) and the referrer's host, and sends them with the
// conversation. The server stores them on the lead (qualification_data.source)
// and on the first turn's meta, once, and the card and the new-lead email
// show one readable line: "Facebook ad · free-consultation · Dec", or
// "Direct" when there is nothing. Nothing here names a trade.

export const SOURCE_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "gclid", "referrer_host"] as const;
export type SourceKey = (typeof SOURCE_KEYS)[number];
export type LeadSource = Partial<Record<SourceKey, string>>;

const MAX = 120;
// click ids are long opaque strings; kept whole enough to match, never used for display
const MAX_CLICK_ID = 300;

/** Strips control characters and angle brackets, collapses space, caps the length. */
function clean(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim();
  return text ? text.slice(0, max) : undefined;
}

/** The parameters of a query string (with or without "?"), the allowed ones only. */
export function sourceFromSearch(search: string, referrer: string, ownHost: string): LeadSource {
  const params = new URLSearchParams(search);
  const out: LeadSource = {};
  for (const key of SOURCE_KEYS) {
    if (key === "referrer_host") continue;
    const v = clean(params.get(key), key === "fbclid" || key === "gclid" ? MAX_CLICK_ID : MAX);
    if (v) out[key] = v;
  }
  // A widget on the host's own site passes its page's host as `ref`; otherwise the browser's referrer.
  const host = hostOf(params.get("ref") ?? "") || hostOf(referrer);
  if (host && host !== ownHost.toLowerCase()) out.referrer_host = host;
  return out;
}

/** The host of a URL or a bare host, lower case, without "www."; "" when it is not one. */
export function hostOf(value: string): string {
  const text = value.trim();
  if (!text) return "";
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
    return url.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** What the server accepts from the request body: only the allowed keys, only strings, capped. Undefined when empty. */
export function parseLeadSource(raw: unknown): LeadSource | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const root = raw as Record<string, unknown>;
  const out: LeadSource = {};
  for (const key of SOURCE_KEYS) {
    const v = clean(root[key], key === "fbclid" || key === "gclid" ? MAX_CLICK_ID : MAX);
    if (v) out[key] = key === "referrer_host" ? hostOf(v) || undefined : v;
    if (out[key] === undefined) delete out[key];
  }
  return Object.keys(out).length ? out : undefined;
}

const NETWORKS: { match: RegExp; name: string }[] = [
  { match: /^(facebook|fb|meta|face(book)?[-_ ]?ads?)$/i, name: "Facebook" },
  { match: /^(instagram|ig)$/i, name: "Instagram" },
  { match: /^(google|google[-_ ]?ads?|adwords)$/i, name: "Google" },
  { match: /^(bing|microsoft)$/i, name: "Bing" },
  { match: /^(tiktok|tt)$/i, name: "TikTok" },
  { match: /^(youtube|yt)$/i, name: "YouTube" },
  { match: /^(linkedin|li)$/i, name: "LinkedIn" },
  { match: /^(twitter|x|t\.co)$/i, name: "X" },
  { match: /^(snapchat|snap)$/i, name: "Snapchat" },
  { match: /^(whatsapp|wa)$/i, name: "WhatsApp" },
];
const HOSTS: { match: RegExp; name: string }[] = [
  { match: /(^|\.)(facebook|fb)\.com$|(^|\.)fb\.me$/, name: "Facebook" },
  { match: /(^|\.)instagram\.com$/, name: "Instagram" },
  { match: /(^|\.)google\.[a-z.]+$/, name: "Google" },
  { match: /(^|\.)bing\.com$/, name: "Bing" },
  { match: /(^|\.)tiktok\.com$/, name: "TikTok" },
  { match: /(^|\.)(youtube\.com|youtu\.be)$/, name: "YouTube" },
  { match: /(^|\.)linkedin\.com$|(^|\.)lnkd\.in$/, name: "LinkedIn" },
  { match: /(^|\.)(twitter\.com|x\.com|t\.co)$/, name: "X" },
  { match: /(^|\.)snapchat\.com$/, name: "Snapchat" },
  { match: /(^|\.)(whatsapp\.com|wa\.me)$/, name: "WhatsApp" },
];
const PAID = /^(cpc|ppc|paid|paid[-_ ]?social|paid[-_ ]?search|display|cpm|cpv|ads?|advert\w*|sponsored|retargeting|remarketing)$/i;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The channel: "Facebook ad", "Google ad", "Instagram", "Referral: example.com", or the raw utm_source. Null when there is nothing. */
export function channelOf(source: LeadSource | null | undefined): string | null {
  if (!source) return null;
  const sourceName = source.utm_source?.trim();
  const network = sourceName ? NETWORKS.find((n) => n.match.test(sourceName))?.name ?? null : null;
  const host = source.referrer_host ?? "";
  const hostNetwork = host ? HOSTS.find((n) => n.match.test(host))?.name ?? null : null;
  const paid = Boolean(source.fbclid || source.gclid || (source.utm_medium && PAID.test(source.utm_medium)));

  let name = network;
  if (!name && source.fbclid) name = hostNetwork === "Instagram" ? "Instagram" : "Facebook";
  if (!name && source.gclid) name = "Google";
  if (!name && sourceName) return `${sourceName}${paid ? " ad" : ""}`;
  if (!name && hostNetwork) name = hostNetwork;
  if (name) return paid ? `${name} ad` : name;
  if (host) return `Referral: ${host}`;
  return null;
}

/**
 * One readable line for the lead card and the email: channel, campaign,
 * content, and the month of the first visit. "Direct" when there is
 * nothing to say. `at` is the lead's creation time.
 */
export function describeSource(source: LeadSource | null | undefined, at?: string | Date | null): string {
  const channel = channelOf(source);
  const parts: string[] = [];
  if (channel) parts.push(channel);
  const campaign = source?.utm_campaign?.trim();
  if (campaign) parts.push(campaign);
  const content = source?.utm_content?.trim();
  if (content && content !== campaign) parts.push(content);
  if (!parts.length) return "Direct";
  const date = at ? new Date(at) : null;
  if (date && !Number.isNaN(date.getTime())) parts.push(MONTHS[date.getUTCMonth()]);
  return parts.join(" · ");
}

/**
 * The Source line of the new-lead email, in plain words: "Facebook (paid), campaign: free-consultation",
 * "Google", "Referral: example.org", "Direct". The card keeps its own short form (describeSource).
 */
export function describeSourceForEmail(source: LeadSource | null | undefined): string {
  const channel = channelOf(source);
  if (!channel) return "Direct";
  const paid = / ad$/.test(channel);
  const parts = [paid ? `${channel.replace(/ ad$/, "")} (paid)` : channel];
  const campaign = source?.utm_campaign?.trim();
  if (campaign) parts.push(`campaign: ${campaign}`);
  const content = source?.utm_content?.trim();
  if (content && content !== campaign) parts.push(`content: ${content}`);
  return parts.join(", ");
}

/** The stored source of a lead, validated again on the way out (it is a jsonb column anyone with write access could edit). */
export function sourceOfLead(data: { source?: unknown } | null | undefined): LeadSource | undefined {
  return parseLeadSource(data?.source);
}
