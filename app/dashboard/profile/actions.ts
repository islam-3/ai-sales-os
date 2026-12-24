"use server";

import { revalidatePath } from "next/cache";
import { getCurrentTenant } from "@/lib/dashboard-tenant";
import { parseTenantSettings } from "@/lib/tenant-settings";
import { isEmailAddress } from "@/lib/notification-settings";

// Saves the owner's notification settings into tenants.settings.notifications,
// leaving every other setting as it is. An empty address means "the account
// email" (the key is dropped), so changing the account email later is
// followed automatically.
export async function updateNotificationSettings(input: { newLeadEmail: boolean; emailTo: string }): Promise<void> {
  const context = await getCurrentTenant();
  if (!context) throw new Error("You must be signed in to do this");
  const { supabase, tenantId } = context;

  const emailTo = input.emailTo.trim();
  if (emailTo && !isEmailAddress(emailTo)) throw new Error("That email address does not look right");

  const { data: current, error: readError } = await supabase.from("tenants").select("settings").eq("id", tenantId).maybeSingle();
  if (readError || !current) {
    console.error("Failed to read current settings:", readError);
    throw new Error("Failed to save notification settings");
  }

  const settings = parseTenantSettings(current.settings);
  const merged = parseTenantSettings({
    ...settings,
    notifications: { new_lead_email: input.newLeadEmail === true, ...(emailTo ? { email_to: emailTo } : {}) },
  });
  const { error } = await supabase.from("tenants").update({ settings: merged }).eq("id", tenantId);
  if (error) {
    console.error("Failed to update notification settings:", error);
    throw new Error("Failed to save notification settings");
  }
  revalidatePath("/dashboard/profile");
}
