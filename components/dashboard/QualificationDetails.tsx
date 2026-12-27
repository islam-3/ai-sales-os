"use client";

import { languageName } from "@/lib/languages";
import { useState } from "react";
import {
  Calendar,
  Camera,
  ChevronDown,
  Clock,
  Flag,
  Languages,
  MapPin,
  Stethoscope,
  User,
  FileText,
} from "lucide-react";
import { QualificationData } from "@/lib/dashboard";
import { LeadPhotos } from "./LeadPhotos";

const FIELDS: { key: keyof QualificationData; label: string; icon: typeof Stethoscope }[] = [
  { key: "main_concern", label: "Main concern", icon: Stethoscope },
  { key: "priority", label: "Priority", icon: Flag },
  { key: "timeline", label: "Timeline", icon: Clock },
  { key: "travel_country", label: "Travel country", icon: MapPin },
  { key: "duration_of_issue", label: "Duration of issue", icon: Calendar },
  { key: "age", label: "Age", icon: User },
  // Which salesperson this lead should go to. These clinics staff a rep
  // per language, so it belongs with the other routing facts rather than
  // buried in the conversation.
  { key: "visitor_language", label: "Visitor language", icon: Languages },
  { key: "notes", label: "Notes", icon: FileText },
];

export function QualificationDetails({
  leadId,
  data,
  defaultOpen = false,
}: {
  leadId: string;
  data: QualificationData | null;
  /** The lead's own page opens them: that is what the owner came for. */
  defaultOpen?: boolean;
}) {
  // <details> keeps its children mounted while collapsed, so without
  // tracking open state every lead on the page would sign and fetch its
  // photos immediately. Mounting LeadPhotos only once opened keeps the
  // signing genuinely on demand.
  const [isOpen, setIsOpen] = useState(defaultOpen);

  const entries = FIELDS.map((field) => ({
    ...field,
    // visitor_language is stored as a canonical code so routing and
    // filtering key off one value per language. A rep reads "Arabic",
    // not "ar" - the code is for matching, never for showing.
    value:
      field.key === "visitor_language"
        ? languageName(data?.visitor_language) || data?.visitor_language
        : data?.[field.key],
  })).filter((e) => e.value !== undefined && e.value !== null && e.value !== "");

  const attachmentCount = data?.attachments?.length ?? 0;

  if (entries.length === 0 && attachmentCount === 0) return null;

  return (
    <details
      className="group mt-3.5"
      open={defaultOpen || undefined}
      onToggle={(e) => setIsOpen((e.currentTarget as HTMLDetailsElement).open)}
    >
      <summary className="flex cursor-pointer select-none items-center gap-1.5 text-sm font-medium text-muted-foreground marker:hidden [&::-webkit-details-marker]:hidden hover:text-foreground">
        <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" />
        Qualification details
      </summary>
      <div className="mt-3 grid grid-cols-1 gap-4 rounded-lg border bg-muted/30 p-4 sm:grid-cols-2">
        {entries.map(({ key, label, icon: Icon, value }) => (
          <div key={key} className="flex items-start gap-2.5">
            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {label}
              </div>
              <div className="text-sm text-foreground/80">{String(value)}</div>
            </div>
          </div>
        ))}
        {attachmentCount > 0 && (
          // Spans the full width — thumbnails need more room than the
          // two-column text fields.
          <div className="flex items-start gap-2.5 sm:col-span-2">
            <Camera className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Photos{" "}
                <span className="font-normal normal-case tracking-normal">
                  ({attachmentCount})
                </span>
              </div>
              {isOpen && <LeadPhotos leadId={leadId} count={attachmentCount} />}
            </div>
          </div>
        )}
      </div>
    </details>
  );
}
