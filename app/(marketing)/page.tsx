import type { Metadata } from "next";
import { Faq, OVER_PLAN_ANSWER, type FaqItem } from "@/components/marketing/Faq";
import { Features } from "@/components/marketing/Features";
import { FormVsNaroxe } from "@/components/marketing/FormVsNaroxe";
import { Hero } from "@/components/marketing/Hero";
import { HowItWorks } from "@/components/marketing/HowItWorks";
import { Industries } from "@/components/marketing/Industries";
import { TryBand } from "@/components/marketing/TryBand";

const TITLE = "Naroxe | Turn every ad click into a qualified lead";
const DESCRIPTION =
  "Naroxe replaces your lead form with a conversation: it replies to every visitor in seconds, in their language, asks what your sales team would ask, and sends you only the leads worth calling.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  openGraph: { title: TITLE, description: DESCRIPTION, type: "website", siteName: "Naroxe" },
  twitter: { card: "summary", title: TITLE, description: DESCRIPTION },
};

const QUESTIONS: FaqItem[] = [
  { question: "Do I need a website?", answer: "No. Describe your business in a few sentences and share your chat link anywhere." },
  { question: "Will it make things up?", answer: "It answers from the information you give it. Anything it cannot confirm, it leaves to your team." },
  { question: "Which languages does it speak?", answer: "It replies in the language each visitor writes in." },
  { question: "What happens after the trial?", answer: "Choose a plan or stop. There is no card on file, so nothing is charged by surprise." },
  { question: "What if I go over my plan?", answer: OVER_PLAN_ANSWER },
  { question: "Can I turn the emails off?", answer: "Yes, under Profile > Notifications." },
  { question: "Where is my data stored?", answer: "In the EU, in Frankfurt." },
];

export default function HomePage() {
  return (
    <>
      <Hero />
      <FormVsNaroxe />
      <HowItWorks />
      <Features />
      <Industries />
      <TryBand />
      <Faq id="faq-title" title="Questions" items={QUESTIONS} />
    </>
  );
}
