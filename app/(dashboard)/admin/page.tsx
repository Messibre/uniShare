"use client";

import { useState } from "react";
import Link from "next/link";
import { Eye, ShieldAlert } from "lucide-react";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useAdminReadOnly, useAdminStats } from "@/lib/hooks/useAdmin";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AdminStatsGrid } from "@/components/admin/AdminStatsGrid";
import {
  AdminUsersPanel,
  type VerifiedFilter,
} from "@/components/admin/AdminUsersPanel";
import { AdminAttentionQueue } from "@/components/admin/AdminAttentionQueue";
import { AdminRentalsPanel } from "@/components/admin/AdminRentalsPanel";
import { PlatformItemForm } from "@/components/admin/PlatformItemForm";
import { AdminAuditPanel } from "@/components/admin/AdminAuditPanel";
import { AdminPlatformItemsPanel } from "@/components/admin/AdminPlatformItemsPanel";

export default function AdminPage() {
  const { user } = useAuthStore();
  const { data: stats, isLoading: statsLoading } = useAdminStats();
  const readOnly = useAdminReadOnly();
  // Which tab is open, and the filter a shortcut (queue, stat card) opened it
  // with. `opened` remounts the panel so a shortcut applies even when its tab
  // is already open.
  const [view, setView] = useState({ tab: "users", filter: "", opened: 0 });
  const open = (tab: string, filter = "") =>
    setView((v) => ({ tab, filter, opened: v.opened + 1 }));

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
        <span className="inline-flex items-center gap-2 rounded-full border border-outline-variant bg-surface-container-low px-3 py-1 text-label-sm font-medium text-on-surface-variant">
          Administrator
        </span>
        <h1 className="text-h2 font-semibold text-on-surface">
          Admin dashboard
        </h1>
        <p className="text-body-md text-on-surface-variant">
          Manage users, monitor rentals, and maintain the platform catalog.
        </p>
        <nav aria-label="Admin pages" className="flex gap-4 text-label-lg font-medium">
          <Link href="/admin/money" className="text-primary hover:underline">
            Money to send
          </Link>
          <Link href="/admin/disputes" className="text-primary hover:underline">
            Disputes
          </Link>
        </nav>
      </header>

      {readOnly && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/10 p-4"
        >
          <Eye
            className="mt-0.5 h-5 w-5 shrink-0 text-warning"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <p className="font-medium text-on-surface">
              You are in read-only demo mode
            </p>
            <p className="text-body-sm text-on-surface-variant">
              Look around freely. Verifying, removing and creating are turned
              off for this account.
            </p>
          </div>
        </div>
      )}

      <AdminAttentionQueue onOpen={open} />

      <AdminStatsGrid stats={stats} isLoading={statsLoading} onOpen={open} />

      <Tabs
        value={view.tab}
        onValueChange={(tab) => setView((v) => ({ ...v, tab, filter: "" }))}
        className="flex w-full flex-col"
      >
        <TabsList className="bg-surface-container-low">
          <TabsTrigger value="users">Users</TabsTrigger>
          <TabsTrigger value="rentals">Rentals</TabsTrigger>
          <TabsTrigger value="platform">Platform items</TabsTrigger>
          <TabsTrigger value="audit">Activity</TabsTrigger>
        </TabsList>

        <TabsContent value="users" className="mt-6">
          <AdminUsersPanel
            key={view.opened}
            readOnly={readOnly}
            initialFilter={(view.filter || "all") as VerifiedFilter}
          />
        </TabsContent>

        <TabsContent value="rentals" className="mt-6">
          <AdminRentalsPanel
            key={view.opened}
            initialStatus={view.filter || "all"}
          />
        </TabsContent>

        <TabsContent value="platform" className="mt-6 space-y-8">
          <AdminPlatformItemsPanel />
          <PlatformItemForm readOnly={readOnly} />
        </TabsContent>

        <TabsContent value="audit" className="mt-6">
          <AdminAuditPanel />
        </TabsContent>
      </Tabs>
    </div>
  );
}
