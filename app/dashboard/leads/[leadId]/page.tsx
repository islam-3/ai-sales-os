import { isLocked } from "@/lib/usage-access";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getCurrentTenant } from "@/lib/dashboard-tenant";
import type { LeadProfile } from "@/lib/dashboard";
import { DashboardShell, DashboardMessage } from "@/components/dashboard/DashboardShell";
import { LeadCard } from "@/components/dashboard/LeadCard";

// A lead an owner is reading now, so never cached.
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One lead, on its own page: the lead card (name, number with its
 * WhatsApp button, summary, score) with its details and photos open, and
 * the link to the conversation on the card. This is where the "Open lead"
 * button in the new-lead email lands.
 *
 * Access is RLS plus the explicit tenant filter, through the owner's own
 * client: a lead of another account (the email opened while signed in as
 * someone else) returns nothing, and says so in words instead of showing
 * an empty page.
 */
export default async function LeadPage({ params }: { params: Promise<{ leadId: string }> }) {
  const { leadId } = await params;
  const context = await getCurrentTenant();

  if (!context) {
    return (
      <DashboardMessage>
        We couldn&apos;t find a business for your account. Please log in again.
      </DashboardMessage>
    );
  }

  const { supabase, tenantId, businessName } = context;

  const { data, error } = UUID.test(leadId)
    ? await supabase
        .from("lead_profile")
        .select("id, name, contact_info, status, created_at, ai_summary, qualification_score, qualification_data, session_id")
        .eq("tenant_id", tenantId)
        .eq("id", leadId)
        .maybeSingle()
    : { data: null, error: null };
  // A locked lead is not shown yet; the dashboard says how many are waiting and how they unlock.
  const lead = data && !isLocked((data as { qualification_data?: Record<string, unknown> | null }).qualification_data ?? null) ? (data as unknown as LeadProfile) : null;

  return (
    <DashboardShell businessName={businessName} title="Lead" description="Everything we have on this lead so far.">
      <div className="flex flex-col gap-5">
        <Link
          href="/dashboard"
          className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
          Back to leads
        </Link>

        {error && (
          <p className="rounded-xl border border-destructive/30 bg-destructive/10 p-card-p text-sm text-destructive">
            Failed to load this lead: {error.message}
          </p>
        )}

        {!error && !lead && (
          <div className="rounded-xl border border-dashed p-10 text-center">
            <p className="text-sm font-medium text-foreground">This lead is not available in your account.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              It may belong to another account, or it was removed. If you opened it from an email, sign in with the account the
              email was sent for.
            </p>
          </div>
        )}

        {lead && <LeadCard lead={lead} expanded />}
      </div>
    </DashboardShell>
  );
}
