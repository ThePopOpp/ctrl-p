import type { ReactNode } from "react";

import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";
import { HelpFab } from "@/components/help-fab";

/** Shared chrome (nav + footer + help button) for all public/marketing pages. */
export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SiteNav />
      {children}
      <SiteFooter />
      <HelpFab />
    </>
  );
}
