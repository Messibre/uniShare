"use client";

import Link from "next/link";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { useAuthStore } from "@/lib/stores/auth-store";
import { AdminMoneyPanel } from "@/components/admin/AdminMoneyPanel";

export default function AdminMoneyPage() {
  const { user } = useAuthStore();

  if (user?.role !== "ADMIN") {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-20 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-error/15 text-error">
          <ShieldAlert className="h-7 w-7" aria-hidden="true" />
        </span>
        <h2 className="text-h2 font-semibold text-on-surface">Access denied</h2>
        <p className="max-w-sm text-body-md text-on-surface-variant">
          You need administrator privileges to view this page.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 text-label-sm text-on-surface-variant hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Admin dashboard
        </Link>
        <h1 className="text-h2 font-semibold text-on-surface">Money to send</h1>
        <p className="text-body-md text-on-surface-variant">
          Send each refund and payout by hand, then mark it sent with the transfer&apos;s reference.
          Refunds email the renter.
        </p>
      </header>
      <AdminMoneyPanel />
    </div>
  );
}
