import type { ReactNode } from "react";
import { Container } from "./ui";

export type FaqItem = { question: string; answer: ReactNode };

/** Heading on the left, the questions on the right. Plain definition list: no script. */
export function Faq({ id, title, items }: { id: string; title: string; items: FaqItem[] }) {
  return (
    <section aria-labelledby={id} className="bg-white py-16 md:py-[100px]">
      <Container className="grid gap-10 lg:grid-cols-[1fr_1.7fr]">
        <h2 id={id} className="text-[30px] font-semibold leading-[1.1] tracking-[-0.03em] text-mk-navy sm:text-[42px]">{title}</h2>
        <dl className="divide-y divide-mk-line border-y border-mk-line">
          {items.map((item) => (
            <div key={item.question} className="py-6">
              <dt className="text-lg font-semibold tracking-[-0.01em] text-mk-navy">{item.question}</dt>
              <dd className="mt-2 text-base leading-relaxed text-mk-ink">{item.answer}</dd>
            </div>
          ))}
        </dl>
      </Container>
    </section>
  );
}

/** The answer both pages give, kept in one place so the two cannot drift apart. */
export const OVER_PLAN_ANSWER =
  "The chat keeps answering for up to 20% more conversations. Those leads stay locked until you upgrade, or open when your next month starts and count toward it.";
