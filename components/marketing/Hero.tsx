import { HeroVisual } from "./HeroVisual";
import { ButtonLink, Container, TRIAL_LINE } from "./ui";

// The only h1 on the page.
export function Hero() {
  return (
    <section
      aria-labelledby="hero-title"
      className="bg-mk-hero bg-[radial-gradient(#D3D9E3_1px,transparent_1px)] [background-size:22px_22px] py-14 md:py-[100px]"
    >
      <Container className="grid items-center gap-14 lg:grid-cols-[1fr_1.05fr]">
        <div>
          <p className="inline-block rounded-full border border-mk-line bg-white px-3.5 py-1 text-[13px] font-medium text-mk-navy">
            AI sales assistant for any business
          </p>
          <h1 id="hero-title" className="mt-5 text-[40px] font-semibold leading-[1.04] tracking-[-0.035em] text-mk-navy sm:text-[52px] lg:text-[62px]">
            Turn every ad click into a qualified lead.
          </h1>
          <p className="mt-5 text-lg font-medium text-mk-navy sm:text-xl">Replace your lead form with a conversation that qualifies.</p>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-mk-ink sm:text-lg">
            Naroxe replies to every visitor in seconds, in their own language, asks the questions your sales team would ask, and sends you only the leads worth calling.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/signup">Start free trial</ButtonLink>
            <ButtonLink href="#how" variant="outline">See how it works</ButtonLink>
          </div>
          <p className="mt-4 text-sm text-mk-soft">{TRIAL_LINE}</p>
        </div>
        <HeroVisual />
      </Container>
    </section>
  );
}
