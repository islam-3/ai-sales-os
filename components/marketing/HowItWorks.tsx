import type { ReactNode } from "react";
import { Card, Section, SectionHeading } from "./ui";

// Three steps, each with a small picture on top. The pictures are illustrations built from HTML and CSS.

function AdVisual() {
  return (
    <div className="mx-auto w-[210px] rounded-xl border border-mk-line bg-white p-4">
      <div aria-hidden="true" className="mb-3 h-12 rounded-lg bg-mk-tint" />
      <p className="text-sm font-semibold text-mk-navy">Free consultation</p>
      <span className="mt-3 inline-block rounded-lg bg-mk-navy px-3.5 py-1.5 text-xs font-semibold text-white">Get quote</span>
    </div>
  );
}

function LanguagesVisual() {
  return (
    <ul className="mx-auto flex w-[230px] flex-col gap-2 text-[13px]">
      <li lang="ar" dir="rtl" className="self-end rounded-2xl rounded-br-md bg-mk-navy px-3 py-2 text-white">مرحبا، كم سعر الشقة؟</li>
      <li lang="ar" dir="rtl" className="self-start rounded-2xl rounded-bl-md border border-mk-line bg-white px-3 py-2 text-mk-navy">أهلاً! غرفتين ولا تلاتة؟</li>
      <li lang="tr" dir="ltr" className="self-end rounded-2xl rounded-br-md bg-mk-navy px-3 py-2 text-white">Merhaba, fiyat nedir?</li>
    </ul>
  );
}

function EmailVisual() {
  return (
    <div className="mx-auto w-[240px] rounded-xl border border-mk-line bg-white p-4 text-left">
      <p className="text-[11px] text-mk-soft">leads@getnaroxe.com</p>
      <p className="mt-1 text-sm font-semibold text-mk-navy">New lead: Sara (Smile Clinic)</p>
      <p className="mt-1 text-xs text-mk-ink">Dental implants · in a month · Hot</p>
      <div className="mt-3 flex gap-2">
        <span className="rounded-lg bg-mk-navy px-3 py-1.5 text-xs font-semibold text-white">Open lead</span>
        <span className="rounded-lg border border-mk-line px-3 py-1.5 text-xs font-semibold text-mk-navy">WhatsApp</span>
      </div>
    </div>
  );
}

const STEPS: { number: string; title: string; text: string; visual: ReactNode; label: string }[] = [
  {
    number: "01",
    title: "Share your chat link.",
    text: "Put it in your ads, your Instagram bio, or on your website with one line of code that adds a chat button.",
    visual: <AdVisual />,
    label: "An ad with a Get quote button",
  },
  {
    number: "02",
    title: "Naroxe talks to every visitor.",
    text: "It replies instantly, day and night, in the visitor's language, answers from your business information and collects what your team needs.",
    visual: <LanguagesVisual />,
    label: "A chat in Arabic and Turkish",
  },
  {
    number: "03",
    title: "You get the ready lead.",
    text: "An email arrives the moment a visitor leaves a number, with everything in one card. Open it, or message the lead on WhatsApp in one tap.",
    visual: <EmailVisual />,
    label: "A new-lead email with Open lead and WhatsApp buttons",
  },
];

export function HowItWorks() {
  return (
    <Section id="how" tone="tint" labelledBy="how-title">
      <SectionHeading id="how-title" title="Three steps from click to customer." />
      <ol className="mt-12 grid gap-6 md:grid-cols-3">
        {STEPS.map((step) => (
          <li key={step.number}>
            <Card className="h-full p-6 sm:p-7">
              <div role="img" aria-label={step.label} className="flex h-[190px] items-center justify-center rounded-xl bg-mk-tint">
                {step.visual}
              </div>
              <p className="mt-6 text-sm font-semibold text-mk-soft">{step.number}</p>
              <h3 className="mt-1 text-xl font-semibold tracking-[-0.02em] text-mk-navy">{step.title}</h3>
              <p className="mt-3 text-base leading-relaxed text-mk-ink">{step.text}</p>
            </Card>
          </li>
        ))}
      </ol>
    </Section>
  );
}
