import { supabaseServer } from "./supabase-server";
import { TENANT_SUBSCRIPTION_COLUMNS, type TenantSubscriptionRow } from "./subscription";
import { parseTenantSettings, type TenantSettings } from "./tenant-settings";

export type ResolvedTenant = {
  id: string;
  businessName: string;
  industry: string | null;
  description: string | null;
  settings: TenantSettings;
  /** Public Storage URL of the tenant's logo, or null if none uploaded. */
  logoUrl: string | null;
  /** Raw stored value; callers run it through resolveBrandColor(). */
  brandColor: string | null;
  /** Plan, trial and period columns: what lib/usage-access.ts decides the chat's access from. */
  subscription: TenantSubscriptionRow;
};

// Looks up a tenant by its public slug — the one shared lookup used by
// /chat/[slug]'s page and both of its API routes (chat, upload). Uses
// supabaseServer (service_role) deliberately: this serves anonymous chat
// visitors with no session, the same category as the rest of the /chat
// flow, so it must be able to find any tenant regardless of who's asking.
//
// Returns null if the slug doesn't match any tenant — every caller must
// treat that as "not found" and show a clear error, never fall back to
// any default tenant.
//
// THROWS TenantStoreUnavailable when the database cannot be asked at all.
// The two used to be the same null, so on 27 November 2026, with the
// Supabase project paused, every chat answered "Unknown chat link": a
// visitor got no reply and nothing in the logs said why. Not found is
// the visitor's link; unreachable is our outage, and the callers treat
// them differently (the chat serves its safe fallback, the page says
// "temporarily unavailable").

/** The database could not be reached to look a tenant up. */
export class TenantStoreUnavailable extends Error {
  constructor(public readonly detail: unknown) {
    super("tenant store unreachable");
    this.name = "TenantStoreUnavailable";
  }
}
export async function resolveTenantBySlug(slug: string): Promise<ResolvedTenant | null> {
  const { data, error } = await supabaseServer
    .from("tenants")
    .select(`id, business_name, industry, description, settings, logo_url, brand_color, ${TENANT_SUBSCRIPTION_COLUMNS}`)
    .eq("slug", slug)
    .maybeSingle();

  if (error) {
    console.error("[tenant] DATABASE UNREACHABLE: could not look up a chat link", { slug, error });
    throw new TenantStoreUnavailable(error);
  }
  if (!data) return null;

  return {
    id: data.id,
    businessName: data.business_name,
    industry: data.industry ?? null,
    description: data.description ?? null,
    settings: parseTenantSettings(data.settings),
    logoUrl: data.logo_url ?? null,
    brandColor: data.brand_color ?? null,
    subscription: {
      plan_id: data.plan_id ?? null,
      subscription_status: data.subscription_status ?? null,
      trial_started_at: data.trial_started_at ?? null,
      trial_ends_at: data.trial_ends_at ?? null,
      current_period_start: data.current_period_start ?? null,
      current_period_end: data.current_period_end ?? null,
      current_period_conversations: data.current_period_conversations ?? null,
    },
  };
}
