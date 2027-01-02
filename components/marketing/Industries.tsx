import { Card, Section, SectionHeading } from "./ui";

const INDUSTRIES = [
  { name: "Clinics", question: "Can you send a photo of your teeth?", text: "Qualifies treatment requests and collects photos before the consultation." },
  { name: "Real estate", question: "Which area, and what budget?", text: "Learns budget, area and timing before an agent calls." },
  { name: "Car dealers", question: "Will you trade in your current car?", text: "Asks about the model, budget, trade-in and financing." },
  { name: "Courses", question: "When would you like to start?", text: "Finds the right program and start date." },
];

export function Industries() {
  return (
    <Section tone="tint" labelledBy="industries-title">
      <SectionHeading id="industries-title" title="One assistant, any business." text="If your sales start with questions, Naroxe can ask them." />
      <ul className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {INDUSTRIES.map((industry) => (
          <li key={industry.name}>
            <Card className="h-full p-6">
              <h3 className="text-lg font-semibold tracking-[-0.02em] text-mk-navy">{industry.name}</h3>
              <p className="mt-4 rounded-2xl rounded-bl-md bg-mk-navy px-3.5 py-2.5 text-sm leading-snug text-white">{industry.question}</p>
              <p className="mt-4 text-base leading-relaxed text-mk-ink">{industry.text}</p>
            </Card>
          </li>
        ))}
      </ul>
    </Section>
  );
}
