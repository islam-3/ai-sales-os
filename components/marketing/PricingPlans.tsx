"use client";

import Link from "next/link";
import { useState } from "react";

// The only client component on the site: the monthly / yearly switch. The plans come from lib/plans.ts
// through the page, so no price is written twice.

export type PricingPlan = {
  id: string;
  name: string;
  description: string;
  conversations: number;
  monthly: number;
  yearly: number;
  popular: boolean;
};

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;

const TAB = "min-h-11 rounded-full px-5 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mk-link";

export function PricingPlans({ plans }: { plans: PricingPlan[] }) {
  const [yearly, setYearly] = useState(false);
  return (
    <div>
      <div role="group" aria-label="Billing period" className="mx-auto flex w-fit gap-1 rounded-full border border-mk-line bg-white p-1">
        <button type="button" aria-pressed={!yearly} onClick={() => setYearly(false)} className={`${TAB} ${!yearly ? "bg-mk-navy text-white" : "text-mk-ink hover:text-mk-link"}`}>
          Monthly
        </button>
        <button type="button" aria-pressed={yearly} onClick={() => setYearly(true)} className={`${TAB} ${yearly ? "bg-mk-navy text-white" : "text-mk-ink hover:text-mk-link"}`}>
          Yearly · 2 months free
        </button>
      </div>

      <ul className="mt-10 grid gap-6 lg:grid-cols-3">
        {plans.map((plan) => (
          <li key={plan.id}>
            <article
              aria-labelledby={`plan-${plan.id}`}
              className={`flex h-full flex-col rounded-[20px] border bg-white p-7 sm:p-8 ${plan.popular ? "border-mk-navy shadow-[0_20px_50px_-30px_rgba(22,36,58,0.5)]" : "border-mk-line"}`}
            >
              <div className="flex items-center justify-between gap-3">
                <h2 id={`plan-${plan.id}`} className="text-2xl font-semibold tracking-[-0.02em] text-mk-navy">{plan.name}</h2>
                {plan.popular && <span className="rounded-full bg-mk-navy px-3 py-1 text-xs font-semibold text-white">Most popular</span>}
              </div>
              <p className="mt-2 text-[15px] leading-relaxed text-mk-ink">{plan.description}</p>
              <p className="mt-6 text-[44px] font-semibold leading-none tracking-[-0.03em] text-mk-navy">
                {usd(yearly ? plan.yearly : plan.monthly)}
                <span className="ml-1.5 text-base font-medium tracking-normal text-mk-soft">{yearly ? "per year" : "per month"}</span>
              </p>
              <p className="mt-3 text-base font-medium text-mk-navy">{plan.conversations.toLocaleString("en-US")} conversations / month</p>
              <Link
                href="/signup"
                className={`mt-8 inline-flex min-h-11 items-center justify-center rounded-xl border px-6 text-[15px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mk-link ${
                  plan.popular ? "border-mk-navy bg-mk-navy text-white hover:bg-mk-navy/90" : "border-mk-line bg-white text-mk-navy hover:border-mk-navy"
                }`}
              >
                Start free trial
              </Link>
            </article>
          </li>
        ))}
      </ul>
    </div>
  );
}
