"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SectionCard, SectionCardFooter } from "@/components/dashboard/SectionCard";
import type { TenantSettings } from "@/lib/tenant-settings";
import { suggestedLeadLanguage } from "@/lib/lead-language";
import { LanguageMultiPicker, LanguagePicker } from "@/components/dashboard/LanguagePicker";
import { resolveLanguageCode } from "@/lib/languages";
import { updateBusinessSettings } from "@/app/dashboard/business/actions";
import { MAX_PHOTO_ROWS, NEUTRAL_PHOTO_ASK, parsePhotoRequests, type PhotoRequestRow } from "@/lib/photo-request";

export function OperationsForm({ initial }: { initial: TenantSettings }) {
  const router = useRouter();
  // Codes, not free text. parseTenantSettings has already normalised
  // whatever was stored, so this is a list of codes for anything it
  // recognised and the original string for anything it did not.
  const initialLanguages = initial.languages ?? [];

  const [openingHours, setOpeningHours] = useState(initial.opening_hours ?? "");
  const [languages, setLanguages] = useState<string[]>(initialLanguages);
  const [serviceArea, setServiceArea] = useState(initial.service_area ?? "");
  const [currency, setCurrency] = useState(initial.currency ?? "");
  // "auto" is "not set": the assistant judges from the business's own information.
  const photoChoice = (v: boolean | undefined) => (v === true ? "yes" : v === false ? "no" : "auto");
  const [askForPhoto, setAskForPhoto] = useState(photoChoice(initial.ask_for_photo));
  // What to ask for, per service, in the owner's own words (used when the answer above is yes).
  const [photoRows, setPhotoRows] = useState<PhotoRequestRow[]>(initial.photo_requests?.rows ?? []);
  const [photoDefault, setPhotoDefault] = useState(initial.photo_requests?.default_ask ?? "");
  const photoRequestsValue = () => parsePhotoRequests({ rows: photoRows, default_ask: photoDefault });
  const photoRequestsKey = (v: unknown) => JSON.stringify(parsePhotoRequests(v) ?? null);
  // Pre-filled from the first spoken language the FIRST time this is seen,
  // as a suggestion the owner can change. Not bound to that field: it
  // answers a different question, and reordering "languages spoken" must
  // not silently change the language of every future lead.
  const [leadLanguage, setLeadLanguage] = useState(
    initial.lead_language ?? resolveLanguageCode(suggestedLeadLanguage(initial)) ?? "en"
  );
  // Same first-load suggestion, different question: this one decides what
  // a visitor is greeted in before they have written anything.
  const [chatLanguage, setChatLanguage] = useState(
    initial.chat_language ?? resolveLanguageCode(suggestedLeadLanguage(initial)) ?? "en"
  );

  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isDirty =
    openingHours !== (initial.opening_hours ?? "") ||
    languages.join(",") !== initialLanguages.join(",") ||
    serviceArea !== (initial.service_area ?? "") ||
    currency !== (initial.currency ?? "") ||
    askForPhoto !== photoChoice(initial.ask_for_photo) ||
    photoRequestsKey({ rows: photoRows, default_ask: photoDefault }) !== photoRequestsKey(initial.photo_requests) ||
    leadLanguage !== (initial.lead_language ?? resolveLanguageCode(suggestedLeadLanguage(initial)) ?? "en") ||
    chatLanguage !== (initial.chat_language ?? resolveLanguageCode(suggestedLeadLanguage(initial)) ?? "en");

  function set<T>(setter: (v: T) => void) {
    return (value: T) => {
      setter(value);
      setSaved(false);
    };
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    setIsSubmitting(true);

    try {
      await updateBusinessSettings({
        opening_hours: openingHours,
        // Already a list of canonical codes: the picker cannot produce
        // anything else, which is the point of it being a fixed list.
        languages,
        service_area: serviceArea,
        currency: currency,
        // undefined is dropped by the parser: back to "not set".
        ask_for_photo: askForPhoto === "yes" ? true : askForPhoto === "no" ? false : undefined,
        // Always sent, so clearing the list clears it; empty rows are dropped by the parser.
        photo_requests: photoRequestsValue(),
        lead_language: leadLanguage,
        chat_language: chatLanguage,
      });
      setSaved(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save business details");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <SectionCard
        title="Operations"
        description="Practical details the assistant can answer questions about."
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
            <Button type="submit" size="sm" disabled={isSubmitting || !isDirty}>
              {isSubmitting ? "Saving…" : "Save changes"}
            </Button>
          </SectionCardFooter>
        }
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="opening-hours" className="text-xs text-muted-foreground">
            Opening hours
          </Label>
          {/* Free text on purpose: real hours include split shifts, seasonal
              changes and "by appointment only", which a per-day grid can't
              express. The assistant just reads this out. */}
          <Textarea
            id="opening-hours"
            value={openingHours}
            onChange={(e) => set(setOpeningHours)(e.target.value)}
            placeholder="e.g. Mon–Fri 09:00–18:00, Sat 10:00–14:00, closed Sundays"
            rows={2}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="languages" className="text-xs text-muted-foreground">
            Languages spoken
          </Label>
          <LanguageMultiPicker
            id="languages"
            value={languages}
            onChange={(codes) => set(setLanguages)(codes)}
          />
          <p className="text-xs text-muted-foreground">
            Who the assistant can serve. Type to search in English or in the language&apos;s own
            script.
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="chat-language" className="text-xs text-muted-foreground">
            Default chat language
          </Label>
          <LanguagePicker
            id="chat-language"
            value={chatLanguage}
            onChange={(code) => set(setChatLanguage)(code)}
          />
          <p className="text-xs text-muted-foreground">
            The language visitors are greeted in before they write anything. Once they write, the
            assistant replies in their language automatically. Review the greeting itself below.
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="lead-language" className="text-xs text-muted-foreground">
            Language for lead summaries
          </Label>
          <LanguagePicker
            id="lead-language"
            value={leadLanguage}
            onChange={(code) => set(setLeadLanguage)(code)}
          />
          <p className="text-xs text-muted-foreground">
            The language your team reads leads in — summaries, notes and qualification details are
            written in it. Not the languages the assistant speaks to visitors in. What visitors
            themselves wrote is always kept in their own words.
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="service-area" className="text-xs text-muted-foreground">
            Service area
          </Label>
          <Input
            id="service-area"
            value={serviceArea}
            onChange={(e) => set(setServiceArea)(e.target.value)}
            placeholder="e.g. Istanbul and surrounding areas; international clients welcome"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="currency" className="text-xs text-muted-foreground">
            Currency
          </Label>
          <Input
            id="currency"
            value={currency}
            onChange={(e) => set(setCurrency)(e.target.value)}
            placeholder="e.g. USD"
            className="sm:max-w-[12rem]"
          />
          <p className="text-xs text-muted-foreground">
            What prices are quoted in, if you discuss pricing.
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ask-for-photo" className="text-xs text-muted-foreground">
            Ask visitors for a photo before the team follows up
          </Label>
          <Select value={askForPhoto} onValueChange={set(setAskForPhoto)}>
            <SelectTrigger id="ask-for-photo" className="sm:max-w-[20rem]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="yes">Yes</SelectItem>
              <SelectItem value="no">No</SelectItem>
              <SelectItem value="auto">Not set (decide from my business information)</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            When yes, the assistant asks once for a photo, so your team can see what the visitor
            needs before following up.
          </p>
        </div>

        {askForPhoto === "yes" && (
          <div className="flex flex-col gap-2">
            <Label className="text-xs text-muted-foreground">What to ask visitors to send</Label>
            <p className="text-xs text-muted-foreground">
              One row per service: the service name, then what to ask visitors to send, in your own
              words. The assistant uses the row whose service the visitor is talking about, and says
              it in the visitor&apos;s language. In the service name you can list the words visitors
              use, e.g. &quot;Dental: teeth, implants, crowns&quot;. Example: &quot;Hair transplant&quot; &rarr;
              &quot;photos of your scalp from the top, front and back&quot;.
            </p>
            {photoRows.map((row, i) => (
              <div key={i} className="flex flex-col gap-1.5 sm:flex-row sm:items-start">
                <Input
                  aria-label={`Service ${i + 1}`}
                  value={row.service}
                  onChange={(e) => {
                    set(setPhotoRows)(photoRows.map((r, j) => (j === i ? { ...r, service: e.target.value } : r)));
                  }}
                  placeholder="Service, e.g. Dental treatment"
                  maxLength={120}
                  className="sm:max-w-[14rem]"
                />
                <Textarea
                  aria-label={`What to ask for, service ${i + 1}`}
                  value={row.ask}
                  onChange={(e) => {
                    set(setPhotoRows)(photoRows.map((r, j) => (j === i ? { ...r, ask: e.target.value } : r)));
                  }}
                  placeholder="e.g. photos of your teeth, or an X-ray if you have one"
                  maxLength={300}
                  rows={2}
                  className="sm:max-w-[28rem]"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => set(setPhotoRows)(photoRows.filter((_, j) => j !== i))}
                >
                  Remove
                </Button>
              </div>
            ))}
            {photoRows.length < MAX_PHOTO_ROWS && (
              <div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => set(setPhotoRows)([...photoRows, { service: "", ask: "" }])}
                >
                  Add a service
                </Button>
              </div>
            )}
            <Label htmlFor="photo-default" className="text-xs text-muted-foreground">
              Any other service
            </Label>
            <Textarea
              id="photo-default"
              value={photoDefault}
              onChange={(e) => set(setPhotoDefault)(e.target.value)}
              placeholder={NEUTRAL_PHOTO_ASK}
              maxLength={300}
              rows={2}
              className="sm:max-w-[28rem]"
            />
            <p className="text-xs text-muted-foreground">
              Used when no row matches. Left empty, the assistant asks for &quot;{NEUTRAL_PHOTO_ASK}&quot;.
            </p>
          </div>
        )}
      </SectionCard>
    </form>
  );
}
