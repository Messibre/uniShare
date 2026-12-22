import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/PageHeader";
import { AdminDisputesPanel } from "@/components/admin/AdminDisputesPanel";

export const metadata: Metadata = { title: "Disputes" };

export default function AdminDisputesPage() {
  return (
    <>
      <PageHeader
        title="Disputes"
        description="Read both sides, then decide. The renter and the owner see your decision and your reason."
      />
      <AdminDisputesPanel />
    </>
  );
}
