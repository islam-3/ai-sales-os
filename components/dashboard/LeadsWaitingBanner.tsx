import Link from "next/link";
import { Lock, ArrowRight } from "lucide-react";

// Leads that exist but are locked (the plan's conversations ran out, or there is no active plan).
// They unlock when the next month starts or the moment the plan is upgraded; this is the prompt.
export function LeadsWaitingBanner({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <div className="mb-6 rounded-xl border border-warning/25 bg-warning/10 p-4">
      <div className="flex items-start gap-3">
        <Lock className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-foreground">
            {count} {count === 1 ? "lead" : "leads"} waiting
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {count === 1 ? "A visitor" : "Visitors"} left {count === 1 ? "their" : "their"} details after your plan&apos;s conversations ran out. {count === 1 ? "It unlocks" : "They unlock"} when the next month starts, or right away when you upgrade.
          </p>
          <Link
            href="/dashboard/billing"
            className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
          >
            Upgrade to unlock
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
