import Link from "next/link";
import { ButtonLink, Container, Logo } from "./ui";

const LINK = "text-[15px] font-medium text-mk-ink transition-colors hover:text-mk-link focus-visible:outline focus-visible:outline-2 focus-visible:outline-mk-link";

/** Logo, the three links, and the trial button. Signed in, "Log in" becomes "Dashboard". */
export function SiteHeader({ signedIn }: { signedIn: boolean }) {
  return (
    <header className="sticky top-0 z-30 border-b border-mk-line bg-white/95 backdrop-blur">
      <Container className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3 sm:flex-nowrap">
        <Link href="/" aria-label="Naroxe home" className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-mk-link">
          <Logo />
        </Link>
        <nav aria-label="Main" className="order-3 flex w-full items-center justify-center gap-6 pb-1 sm:order-none sm:w-auto sm:pb-0">
          <Link href="/#how" className={LINK}>How it works</Link>
          <Link href="/pricing" className={LINK}>Pricing</Link>
          {signedIn ? <Link href="/dashboard" className={LINK}>Dashboard</Link> : <Link href="/login" className={LINK}>Log in</Link>}
        </nav>
        <ButtonLink href="/signup">Start free trial</ButtonLink>
      </Container>
    </header>
  );
}
