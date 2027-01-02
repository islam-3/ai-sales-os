import type { Metadata } from "next";
import Link from "next/link";
import { Faq, OVER_PLAN_ANSWER, type FaqItem } from "@/components/marketing/Faq";
import { PricingPlans, type PricingPlan } from "@/components/marketing/PricingPlans";
import { Container } from "@/components/marketing/ui";
import { PLANS } from "@/lib/plans";

const TITLE = "Pricing | Naroxe";
const DESCRIPTION = "Start free for 7 days. Every feature in every plan; pay only when Naroxe is bringing you leads.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  openGraph: { title: TITLE, description: DESCRIPTION, type: "website", siteName: "Naroxe" },
  twitter: { card: "summary", title: TITLE, description: DESCRIPTION },
};

const POPULAR_PLAN = "growth";

// Straight from lib/plans.ts: the trial is not on the pricing table, and a plan without prices cannot be shown.
const plans: PricingPlan[] = Object.values(PLANS).flatMap((plan) =>
  plan.purchasable && plan.priceUsd !== null && plan.annualPriceUsd !== null
    ? [{ id: plan.id, name: plan.name, description: plan.description, conversations: plan.conversationLimit, monthly: plan.priceUsd, yearly: plan.annualPriceUsd, popular: plan.id === POPULAR_PLAN }]
    : []
);

const QUESTIONS: FaqItem[] = [
  { question: "What counts as a conversation?", answer: "One visitor's chat, however many messages it has." },
  { question: "What does the free trial include?", answer: "Everything, for 7 days or 100 conversations, whichever comes first. No card needed, and every lead is yours." },
  { question: "What if I go over my plan?", answer: OVER_PLAN_ANSWER },
  { question: "Can I change or cancel my plan?", answer: "Yes, at any time from your dashboard." },
  {
    question: "Do you offer refunds?",
    answer: (
      <>
        Yes, within 14 days of your first payment. See the{" "}
        <Link href="/refund" className="font-medium text-mk-navy underline underline-offset-4 hover:text-mk-link">Refund Policy</Link>.
      </>
    ),
  },
];

export default function PricingPage() {
  return (
    <>
      <section aria-labelledby="pricing-title" className="bg-mk-hero py-14 md:py-[100px]">
        <Container>
          <div className="mx-auto max-w-3xl text-center">
            <h1 id="pricing-title" className="text-[36px] font-semibold leading-[1.06] tracking-[-0.035em] text-mk-navy sm:text-[52px] lg:text-[62px]">
              Simple pricing. Every feature in every plan.
            </h1>
            <p className="mt-5 text-base leading-relaxed text-mk-ink sm:text-lg">Start free for 7 days. Pay only when Naroxe is bringing you leads.</p>
          </div>
          <div className="mt-12">
            <PricingPlans plans={plans} />
          </div>
          <p className="mx-auto mt-10 max-w-3xl text-center text-base leading-relaxed text-mk-ink">
            Every plan includes all languages, photo and document requests, lead scoring, source tracking, Meta Pixel, the website chat button and email alerts.
          </p>
          <p className="mt-3 text-center text-sm text-mk-soft">Prices in US dollars. Sales tax is added at checkout where it applies.</p>
        </Container>
      </section>
      <Faq id="pricing-faq-title" title="Pricing questions" items={QUESTIONS} />
    </>
  );
}
