import Link from "next/link";
import { HeldWeek } from "@/components/auth/HeldWeek";
import { LogoMark } from "@/components/shared/Logo";
import { ROUTES } from "@/lib/utils/constants";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:grid-cols-2">
      {/* On wide screens the left edge lines up with the header of the other pages. */}
      <div className="flex flex-col px-4 lg:px-6 xl:pl-[max(1.5rem,calc((100vw-80rem)/2+1.5rem))]">
        <header className="flex h-16 items-center justify-between gap-4">
          <Link
            href={ROUTES.HOME}
            className="-ml-1 inline-flex h-11 items-center gap-2.5 rounded-sm px-1 text-body-lg font-semibold tracking-[-0.02em] text-on-surface hover:no-underline"
          >
            <LogoMark />
            UniShare
          </Link>
          <Link
            href={ROUTES.ITEMS}
            className="inline-flex h-11 items-center text-label-md text-on-surface-variant hover:text-on-surface"
          >
            Browse gear
          </Link>
        </header>
        <main id="main" tabIndex={-1} className="w-full max-w-104 pt-8 pb-16 outline-none lg:pt-16">
          {children}
        </main>
      </div>
      <div className="hidden border-l border-outline bg-surface-container-low md:block">
        <div className="sticky top-0 h-dvh max-h-240">
          <HeldWeek />
        </div>
      </div>
    </div>
  );
}
