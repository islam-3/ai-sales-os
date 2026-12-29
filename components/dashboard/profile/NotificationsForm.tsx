"use client";

import { useState, FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SectionCard, SectionCardFooter } from "@/components/dashboard/SectionCard";
import { updateNotificationSettings } from "@/app/dashboard/profile/actions";

// One email to the owner when a new lead first leaves a contact number.
// On by default; the address defaults to the account email.
export function NotificationsForm({
  initialEnabled,
  initialEmailTo,
  accountEmail,
}: {
  initialEnabled: boolean;
  initialEmailTo: string;
  accountEmail: string;
}) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [emailTo, setEmailTo] = useState(initialEmailTo);
  const [saved, setSaved] = useState({ enabled: initialEnabled, emailTo: initialEmailTo });
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isDirty = enabled !== saved.enabled || emailTo.trim() !== saved.emailTo;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setDone(false);
    setIsSubmitting(true);
    try {
      await updateNotificationSettings({ newLeadEmail: enabled, emailTo });
      setSaved({ enabled, emailTo: emailTo.trim() });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <SectionCard
        title="Notifications"
        description="Get an email the first time a visitor leaves a contact number."
        footer={
          <SectionCardFooter
            status={
              error ? <span className="text-destructive">{error}</span> : done && !isDirty ? <span className="text-success">Saved</span> : null
            }
          >
            <Button type="submit" size="sm" disabled={isSubmitting || !isDirty}>
              {isSubmitting ? "Saving…" : "Save"}
            </Button>
          </SectionCardFooter>
        }
      >
        <p className="text-xs text-muted-foreground">
          To make sure lead emails reach your inbox, add leads@getnaroxe.com to your contacts.
        </p>

        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => {
              setEnabled(e.target.checked);
              setDone(false);
            }}
            className="mt-1 h-4 w-4 rounded border-input accent-primary"
          />
          <span className="text-sm">
            <span className="font-medium text-foreground">Email me about new leads</span>
            <span className="block text-xs text-muted-foreground">One email per lead, with a link to the lead and to WhatsApp.</span>
          </span>
        </label>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="notify-email" className="text-xs text-muted-foreground">
            Send them to
          </Label>
          <Input
            id="notify-email"
            type="email"
            value={emailTo}
            onChange={(e) => {
              setEmailTo(e.target.value);
              setDone(false);
            }}
            placeholder={accountEmail}
            autoComplete="off"
            disabled={!enabled}
          />
          <p className="text-xs text-muted-foreground">Leave empty to use your account email ({accountEmail}).</p>
        </div>
      </SectionCard>
    </form>
  );
}
