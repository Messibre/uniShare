import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Footer } from "@/components/shared/Footer";
import { Navbar } from "@/components/shared/Navbar";
import { ROUTES } from "@/lib/utils/constants";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-7xl flex-1 flex-col justify-center px-4 py-16 outline-none lg:px-6"
      >
        <div aria-hidden="true" className="mb-8 flex h-10 max-w-md border-b border-outline">
          {Array.from({ length: 7 }, (_, i) => (
            <span key={i} className="relative flex-1 border-l border-outline last:border-r">
              {i === 2 && (
                <span
                  className="hold absolute inset-y-1.5 left-0 w-[300%]"
                  data-state="asked"
                />
              )}
            </span>
          ))}
        </div>
        <h1 className="text-title">There is no page here</h1>
        <p className="mt-2 max-w-[52ch] text-on-surface-variant">
          The link may be old, or the address may have a typing mistake.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button render={<Link href={ROUTES.ITEMS}>Browse gear</Link>} />
          <Button
            variant="outline"
            render={<Link href={ROUTES.HOME}>Go to the home page</Link>}
          />
        </div>
      </main>
      <Footer />
    </div>
  );
}
