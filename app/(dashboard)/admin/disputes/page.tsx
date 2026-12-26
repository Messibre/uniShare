import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/PageHeader";
import { AdminDisputesPanel } from "@/components/admin/AdminDisputesPanel";

export const metadata: Metadata = { title: "Disputes" };

export default function AdminDisputesPage() {
  return (
    <>
      <PageHeader title="Disputes" />
      <AdminDisputesPanel />
    </>
  );
}
