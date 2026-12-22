import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/PageHeader";
import { AdminMoneyPanel } from "@/components/admin/AdminMoneyPanel";

export const metadata: Metadata = { title: "Money to send" };

export default function AdminMoneyPage() {
  return (
    <>
      <PageHeader
        title="Money to send"
        description="Send each amount by hand first. Then mark it sent here, with the reference of the transfer."
      />
      <AdminMoneyPanel />
    </>
  );
}
