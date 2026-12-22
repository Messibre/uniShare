import { Navbar } from "@/components/shared/Navbar";
import { Footer } from "@/components/shared/Footer";
import Link from "next/link";
import { Suspense } from "react";
import { LogoMark } from "@/components/shared/Logo";
import { ROUTES } from "@/lib/utils/constants";
import { PaymentResultBanner } from "@/components/dashboard/PaymentResultBanner";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* An address such as /items/[id] is only known per request, and the
          navbar marks the current page. The rest of the page need not wait. */}
      <Suspense fallback={<BareHeader />}>
        <Navbar />
      </Suspense>
      <main id="main" tabIndex={-1} className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-4 pt-6 pb-16 outline-none sm:pt-8 lg:px-6">
        <Suspense fallback={null}>
          <PaymentResultBanner />
        </Suspense>
        {children}
      </main>
      <Footer />
    </div>
  );
}

/** What of the navbar is the same on every page. Also what shows without JavaScript. */
function BareHeader() {
  return (
    <header className="w-full border-b border-outline bg-surface">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 lg:px-6">
        <Link
          href={ROUTES.HOME}
          className="mr-4 flex h-11 items-center gap-2 text-[17px] font-semibold tracking-[-0.02em] text-on-surface hover:no-underline"
        >
          <LogoMark />
          UniShare
        </Link>
        <Link
          href={ROUTES.ITEMS}
          className="flex h-11 items-center px-3 text-body-sm font-medium text-on-surface-variant max-md:hidden"
        >
          Browse
        </Link>
      </div>
    </header>
  );
}
