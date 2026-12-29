"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SectionCard, SectionCardFooter } from "@/components/dashboard/SectionCard";
import type { TenantSettings } from "@/lib/tenant-settings";
import { isAcceptablePixelInput } from "@/lib/meta-pixel";
import { updateBusinessSettings } from "@/app/dashboard/business/actions";

// The Meta Pixel ID, optional. Empty means the chat page loads nothing.
export function AdvertisingForm({ initial }: { initial: TenantSettings }) {
  const router = useRouter();
  const [pixelId, setPixelId] = useState(initial.meta_pixel_id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const valid = isAcceptablePixelInput(pixelId);
  const isDirty = pixelId.trim() !== (initial.meta_pixel_id ?? "");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    if (!valid) {
      setError("The Pixel ID is digits only.");
      return;
    }
    setIsSubmitting(true);
    try {
      // Empty clears it: the parser drops an empty value, and the merge writes the result.
      await updateBusinessSettings({ meta_pixel_id: pixelId.trim() });
      setSaved(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <SectionCard
        title="Advertising"
        description="Measure the ads that bring people to your chat."
        footer={
          <SectionCardFooter
            status={
              error ? (
                <span className="text-destructive">{error}</span>
              ) : saved ? (
                <span className="flex items-center gap-1.5 text-success">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  Saved
                </span>
              ) : null
            }
          >
            <Button type="submit" size="sm" disabled={isSubmitting || !isDirty || !valid}>
              {isSubmitting ? "Saving…" : "Save changes"}
            </Button>
          </SectionCardFooter>
        }
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="meta-pixel-id" className="text-xs text-muted-foreground">
            Meta Pixel ID (optional)
          </Label>
          <Input
            id="meta-pixel-id"
            inputMode="numeric"
            autoComplete="off"
            value={pixelId}
            onChange={(e) => {
              setPixelId(e.target.value);
              setSaved(false);
            }}
            placeholder="e.g. 123456789012345"
            aria-invalid={!valid}
          />
          <p className="text-xs text-muted-foreground">
            Digits only; find it in Meta Events Manager. When set, your chat page loads the pixel, records a page view,
            and sends a &ldquo;Lead&rdquo; event once per conversation when a visitor first leaves a contact number. Visitors
            are told in the chat&rsquo;s privacy line. Leave empty and nothing is loaded.
          </p>
        </div>
      </SectionCard>
    </form>
  );
}
