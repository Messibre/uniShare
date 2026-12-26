"use client";

import { useRef } from "react";
import { useAdminReadOnly } from "@/lib/hooks/useAdmin";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AdminAuditPanel } from "./AdminAuditPanel";
import { AdminPlatformItemsPanel } from "./AdminPlatformItemsPanel";
import { AdminRentalsPanel } from "./AdminRentalsPanel";
import { AdminUsersPanel } from "./AdminUsersPanel";
import { ADMIN_TABS, LISTS_ID, goTo, useAdminParams, type AdminTab } from "./params";

const LABELS: Record<AdminTab, string> = {
  users: "Users",
  rentals: "Rentals",
  platform: "UniShare's items",
  activity: "Activity",
};

/** Everyone and everything on the site, one list at a time. */
export function AdminLists() {
  const readOnly = useAdminReadOnly();
  const { search, get } = useAdminParams();
  const tab = ADMIN_TABS.find((t) => t === get("tab")) ?? "users";
  // Coming back to a tab brings back its search and filter.
  const left = useRef<Partial<Record<AdminTab, string>>>({});

  const change = (next: AdminTab) => {
    left.current[tab] = search;
    goTo(left.current[next] ?? `tab=${next}`);
  };

  return (
    <section id={LISTS_ID} aria-label="All records" className="mt-10 scroll-mt-4">
      <Tabs className="flex-col" value={tab} onValueChange={(next) => change(next as AdminTab)}>
        <TabsList>
          {ADMIN_TABS.map((t) => (
            <TabsTrigger key={t} value={t}>
              {LABELS[t]}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value={tab} className="rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4">
          {tab === "users" && <AdminUsersPanel readOnly={readOnly} />}
          {tab === "rentals" && <AdminRentalsPanel />}
          {tab === "platform" && <AdminPlatformItemsPanel readOnly={readOnly} />}
          {tab === "activity" && <AdminAuditPanel />}
        </TabsContent>
      </Tabs>
    </section>
  );
}
