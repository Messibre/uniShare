import { Navbar } from "@/components/shared/Navbar";
import { Footer } from "@/components/shared/Footer";
import { Suspense } from "react";
import { PaymentResultBanner } from "@/components/dashboard/PaymentResultBanner";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Navbar />
      <main id="main" tabIndex={-1} className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-4 py-10 pb-32 outline-none scroll-mt-24 lg:px-6 lg:pb-10">
        <Suspense fallback={null}>
          <PaymentResultBanner />
        </Suspense>
        {children}
      </main>
      <Footer />
    </div>
  );
}
