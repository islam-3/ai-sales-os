import Link from "next/link";
import type { ReactNode } from "react";

// The small building blocks every marketing section is made of. White and navy only; the colours are the
// `mk` tokens in tailwind.config.ts.

export function Container({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-[1200px] px-5 sm:px-8 ${className}`}>{children}</div>;
}

const TONES = { white: "bg-white", tint: "bg-mk-tint", navy: "bg-mk-navy" } as const;

export function Section({
  id,
  tone = "white",
  labelledBy,
  children,
}: {
  id?: string;
  tone?: keyof typeof TONES;
  /** The id of the section's heading, so the region has an accessible name. */
  labelledBy: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={labelledBy} className={`${TONES[tone]} scroll-mt-16 py-16 md:py-[100px]`}>
      <Container>{children}</Container>
    </section>
  );
}

export function SectionHeading({
  id,
  title,
  text,
  centered = false,
  inverted = false,
}: {
  id: string;
  title: string;
  text?: string;
  centered?: boolean;
  inverted?: boolean;
}) {
  return (
    <div className={`max-w-2xl ${centered ? "mx-auto text-center" : ""}`}>
      <h2 id={id} className={`text-[30px] font-semibold leading-[1.1] tracking-[-0.03em] sm:text-[42px] ${inverted ? "text-white" : "text-mk-navy"}`}>
        {title}
      </h2>
      {text && <p className={`mt-4 text-base leading-relaxed sm:text-lg ${inverted ? "text-white/80" : "text-mk-ink"}`}>{text}</p>}
    </div>
  );
}

const BUTTONS = {
  navy: "bg-mk-navy text-white hover:bg-mk-navy/90 border border-mk-navy",
  outline: "bg-white text-mk-navy border border-mk-line hover:border-mk-navy",
  white: "bg-white text-mk-navy border border-white hover:bg-white/90",
} as const;

export function ButtonLink({ href, variant = "navy", children }: { href: string; variant?: keyof typeof BUTTONS; children: ReactNode }) {
  return (
    <Link
      href={href}
      className={`inline-flex min-h-11 items-center justify-center rounded-xl px-6 text-[15px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mk-link ${BUTTONS[variant]}`}
    >
      {children}
    </Link>
  );
}

/** The Naroxe mark: a navy square with a white N, and the name. */
export function Logo({ inverted = false, small = false }: { inverted?: boolean; small?: boolean }) {
  const square = small ? "h-6 w-6 text-[13px]" : "h-8 w-8 text-[17px]";
  return (
    <span className="inline-flex items-center gap-2.5">
      <span aria-hidden="true" className={`flex ${square} items-center justify-center rounded-lg font-semibold ${inverted ? "bg-white text-mk-navy" : "bg-mk-navy text-white"}`}>
        N
      </span>
      <span className={`${small ? "text-base" : "text-xl"} font-semibold tracking-[-0.02em] ${inverted ? "text-white" : "text-mk-navy"}`}>Naroxe</span>
    </span>
  );
}

/** A card: white, hairline border, 16-20px radius. */
export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-[18px] border border-mk-line bg-white ${className}`}>{children}</div>;
}

export const TRIAL_LINE = "7 days free · No card needed · Every lead is yours";
