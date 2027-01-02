import type { ReactNode } from "react";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { SiteHeader } from "@/components/marketing/SiteHeader";
import { createSessionClient } from "@/lib/supabase-session";

// The public site. Fixed white-and-navy colours (the `mk` tokens), so the app's dark theme does not change it.
// Whether the visitor is signed in only changes one link in the header, so a failed lookup means "not signed in".
async function isSignedIn(): Promise<boolean> {
  try {
    const { data } = await createSessionClient().auth.getUser();
    return Boolean(data.user);
  } catch {
    return false;
  }
}

export default async function MarketingLayout({ children }: { children: ReactNode }) {
  const signedIn = await isSignedIn();
  return (
    <div className="min-h-screen bg-white text-mk-ink [color-scheme:light]">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-mk-navy focus:px-4 focus:py-2 focus:text-white">
        Skip to content
      </a>
      <SiteHeader signedIn={signedIn} />
      <main id="main">{children}</main>
      <SiteFooter />
    </div>
  );
}
