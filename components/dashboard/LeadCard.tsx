import Link from "next/link";
import { Phone, AlertTriangle, MessagesSquare } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { StatusDropdown } from "./StatusDropdown";
import { QualificationDetails } from "./QualificationDetails";
import { LeadProfile, formatDate, getScoreTier, SCORE_TIER_CLASSES, shownScore, type ShownScore } from "@/lib/dashboard";
import { goalAndSituation, NOT_STATED } from "@/lib/lead-goal";
import { describeSource, sourceOfLead } from "@/lib/lead-source";
import { needsCountryCode, numberLooksInvalid, whatsappLink } from "@/lib/phone-number";

function GoalAndSituation({ lead }: { lead: LeadProfile }) {
  const { goal, situation } = goalAndSituation(lead.qualification_data, { name: lead.name, contact: lead.contact_info });
  const rows: [string, string | null][] = [
    ["Goal", goal],
    ["Situation", situation],
    // Where the visit came from: "Facebook ad · free-consultation · Dec", or "Direct".
    ["Source", describeSource(sourceOfLead(lead.qualification_data), lead.created_at)],
  ];
  return (
    <dl className="mt-4 space-y-1.5 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex gap-3">
          <dt className="w-20 shrink-0 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground pt-0.5">{label}</dt>
          <dd className={value ? "min-w-0 text-foreground" : "min-w-0 italic text-muted-foreground"}>{value ?? NOT_STATED}</dd>
        </div>
      ))}
    </dl>
  );
}

function ScoreBadge({ shown }: { shown: ShownScore }) {
  const { score, capped, modelScore } = shown;
  return (
    <div
      className="flex shrink-0 flex-col items-center gap-1"
      title={capped ? `Scored ${modelScore}, capped while the number looks invalid` : undefined}
    >
      <div
        className={`flex h-11 w-11 items-center justify-center rounded-full border text-sm font-semibold tabular-nums ${
          SCORE_TIER_CLASSES[getScoreTier(score)]
        }`}
      >
        {score ?? "–"}
      </div>
      <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
        Score
      </span>
      {capped && (
        <span className="max-w-[5.5rem] text-center text-[10px] leading-tight text-amber-700 dark:text-amber-500">
          Capped: invalid number
        </span>
      )}
    </div>
  );
}

export function LeadCard({ lead, expanded = false }: { lead: LeadProfile; expanded?: boolean }) {
  return (
    <Card className="shadow-sm transition-colors hover:border-foreground/20">
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className="truncate text-base font-semibold text-foreground">
              {lead.name || <span className="italic text-muted-foreground">Unknown lead</span>}
            </h3>
            <div className="mt-1.5 flex items-center gap-1.5">
              {lead.contact_info ? (
                <>
                  <Phone className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate text-sm text-muted-foreground">
                    {lead.contact_info}
                  </span>
                  {/* Only for a number that looks valid: wa.me needs the
                      full international form, and a wrong number opens a
                      chat with a stranger. See whatsappLink. */}
                  {whatsappLink(lead.contact_info) && (
                    <a
                      href={whatsappLink(lead.contact_info) as string}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-1 shrink-0 rounded-md bg-green-600 px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-green-700"
                    >
                      WhatsApp
                    </a>
                  )}
                </>
              ) : (
                <span className="text-sm italic text-muted-foreground">No contact info yet</span>
              )}
            </div>

            {/* Derived at render, never stored: see lib/phone-number.ts.
                Worth a line of its own rather than a colour on the number,
                because the rep has to act on it before dialling and a
                tinted string is not an instruction. */}
            {needsCountryCode(lead.contact_info) && (
              <p className="mt-1.5 flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-500">
                <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
                <span>No country code — check before dialling from abroad.</span>
              </p>
            )}
            {numberLooksInvalid(lead.contact_info) && (
              <p className="mt-1.5 flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-500">
                <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
                <span>Number looks invalid — check it with the visitor.</span>
              </p>
            )}
          </div>

          <ScoreBadge shown={shownScore(lead)} />
        </div>

        {/* Two lines: what they want, and what it is like for them. Never a
            number, a name or an "ok" (lib/lead-goal.ts). */}
        <GoalAndSituation lead={lead} />

        {lead.ai_summary && (
          <p className="mt-4 rounded-lg border bg-muted/40 px-3.5 py-3 text-sm leading-relaxed text-foreground/80">
            {lead.ai_summary}
          </p>
        )}

        <div className="mt-4 flex items-center justify-between gap-3 border-t pt-3.5">
          <StatusDropdown leadId={lead.id} initialStatus={lead.status} />
          <div className="flex items-center gap-3">
            {/* Only when there is a conversation to open. A lead written
                before the session id was stored would otherwise get a
                link to a page that can only say "not found".

                RLS does the access control: the page queries through the
                owner's own client, and the policy on conversations keeps
                it to tenants they own. */}
            {lead.session_id && (
              <Link
                href={`/dashboard/conversations/${encodeURIComponent(lead.session_id)}?from=leads`}
                className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              >
                <MessagesSquare className="h-3.5 w-3.5" />
                View conversation
              </Link>
            )}
            <span className="text-xs text-muted-foreground">{formatDate(lead.created_at)}</span>
          </div>
        </div>

        <QualificationDetails leadId={lead.id} data={lead.qualification_data} defaultOpen={expanded} />
      </CardContent>
    </Card>
  );
}
