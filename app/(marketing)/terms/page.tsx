import type { Metadata } from "next";
import { Container } from "@/components/marketing/ui";

export const metadata: Metadata = {
  title: "Terms of Service | Naroxe",
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <Container className="py-24">
      <h1 className="text-[36px] font-semibold tracking-[-0.03em] text-mk-navy">Terms of Service</h1>
      <p className="mt-4 text-lg text-mk-ink">This page is being written.</p>
    </Container>
  );
}
