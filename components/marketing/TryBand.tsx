import { ButtonLink, Container } from "./ui";

export function TryBand() {
  return (
    <section aria-labelledby="try-title" className="bg-mk-navy py-16 text-center md:py-[100px]">
      <Container>
        <h2 id="try-title" className="text-[30px] font-semibold leading-[1.1] tracking-[-0.03em] text-white sm:text-[42px]">
          Try it on your own business.
        </h2>
        <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-white/85 sm:text-lg">
          Paste your website link when you sign up. Naroxe reads it, sets up your assistant in about 30 seconds, and you can chat with it straight away. No website? Describe your business in a few sentences instead.
        </p>
        <div className="mt-8"><ButtonLink href="/signup" variant="white">Start free trial</ButtonLink></div>
        <p className="mt-4 text-sm text-white/75">7 days free · 100 conversations · No card needed · Every lead is yours</p>
      </Container>
    </section>
  );
}
