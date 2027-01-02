import Link from "next/link";
import { Container, Logo } from "./ui";

const LINK = "text-sm text-mk-soft transition-colors hover:text-mk-link focus-visible:outline focus-visible:outline-2 focus-visible:outline-mk-link";

export function SiteFooter() {
  return (
    <footer className="border-t border-mk-line bg-white py-10">
      <Container className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
        <div className="flex items-center gap-4">
          <Logo small />
          <p className="text-sm text-mk-soft">© 2027 Naroxe</p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
          <Link href="/terms" className={LINK}>Terms</Link>
          <Link href="/privacy" className={LINK}>Privacy</Link>
          <Link href="/refund" className={LINK}>Refund</Link>
          <a href="mailto:hello@getnaroxe.com" className={LINK}>hello@getnaroxe.com</a>
        </nav>
      </Container>
    </footer>
  );
}
