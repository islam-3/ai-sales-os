import { Card, Section, SectionHeading } from "./ui";

const LABEL = "text-xs font-semibold uppercase tracking-[0.08em]";

/** What a lead form gives you, against the lead card Naroxe sends. */
export function FormVsNaroxe() {
  return (
    <Section labelledBy="cold-title">
      <SectionHeading
        id="cold-title"
        title="Most leads go cold before anyone replies."
        text="A form tells you someone clicked. Your team still has to call, ask everything again, and find out most were only curious."
      />
      <div className="mt-12 grid gap-6 md:grid-cols-2">
        <Card className="bg-mk-tint p-7 sm:p-9">
          <h3 className={`${LABEL} text-mk-soft`}>What a form gives you</h3>
          <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-xl border border-mk-line bg-white p-5 text-[15px]">
            <dt className="text-mk-soft">Name:</dt>
            <dd className="font-medium text-mk-navy">Omar</dd>
            <dt className="text-mk-soft">Phone:</dt>
            <dd className="font-medium text-mk-navy">+90 5•• ••• ••12</dd>
          </dl>
          <p className="mt-6 text-base leading-relaxed text-mk-ink">
            No goal, no budget, no timing. Your team calls blind, often a day later, when Omar has already spoken to someone else.
          </p>
        </Card>

        <div className="rounded-[18px] bg-mk-navy p-7 sm:p-9">
          <h3 className={`${LABEL} text-white/70`}>What Naroxe gives you</h3>
          <div className="mt-5 rounded-xl bg-white p-5">
            <div className="flex items-center justify-between gap-3">
              <p className="text-base font-semibold text-mk-navy">Omar</p>
              <span className="rounded-full bg-mk-navy px-2.5 py-0.5 text-xs font-semibold text-white">85 · Hot</span>
            </div>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-mk-soft">Goal:</dt>
              <dd className="text-mk-navy">Buy a two-bedroom apartment</dd>
              <dt className="text-mk-soft">Situation:</dt>
              <dd className="text-mk-navy">Moving for work, budget around $250,000</dd>
              <dt className="text-mk-soft">Timing:</dt>
              <dd className="text-mk-navy">Within three months</dd>
              <dt className="text-mk-soft">Source:</dt>
              <dd className="text-mk-navy">Instagram (paid), spring-offers</dd>
            </dl>
          </div>
          <p className="mt-6 text-base leading-relaxed text-white/85">
            No more “Hi, you filled in our form, what were you looking for?” calls. You already know.
          </p>
        </div>
      </div>
    </Section>
  );
}
