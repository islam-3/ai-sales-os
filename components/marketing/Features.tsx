import { BarChart3, Camera, Clock, Globe2, MapPin, Megaphone, type LucideIcon } from "lucide-react";
import { Card, Section, SectionHeading } from "./ui";

const FEATURES: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: Globe2, title: "Speaks your customer’s language", text: "Arabic, Turkish, Russian or English: Naroxe answers in the language the visitor writes in." },
  { icon: Clock, title: "Always on", text: "Nights, weekends and holidays included. No visitor waits for office hours." },
  { icon: Camera, title: "Asks for photos or documents", text: "You choose what to ask for each service, like photos of a car or an X-ray for a dental quote." },
  { icon: MapPin, title: "Knows where each lead came from", text: "The ad, campaign, website or direct link shows on every lead." },
  { icon: Megaphone, title: "Works with your ads", text: "Add your Meta Pixel ID and Ads Manager counts every lead and what it cost." },
  { icon: BarChart3, title: "Every lead scored", text: "Hot, warm or cold, so your team knows who to call first." },
];

export function Features() {
  return (
    <Section labelledBy="features-title">
      <SectionHeading id="features-title" title="Built to sell, not just to chat." />
      <ul className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map(({ icon: Icon, title, text }) => (
          <li key={title}>
            <Card className="h-full p-6 sm:p-7">
              <span aria-hidden="true" className="flex h-11 w-11 items-center justify-center rounded-xl border border-mk-line bg-mk-tint text-mk-navy">
                <Icon className="h-5 w-5" strokeWidth={1.6} />
              </span>
              <h3 className="mt-5 text-lg font-semibold tracking-[-0.02em] text-mk-navy">{title}</h3>
              <p className="mt-2 text-base leading-relaxed text-mk-ink">{text}</p>
            </Card>
          </li>
        ))}
      </ul>
    </Section>
  );
}
