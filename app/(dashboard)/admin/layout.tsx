import type { Metadata } from "next";
import { AdminFrame } from "@/components/admin/AdminFrame";

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s | UniShare" },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminFrame>{children}</AdminFrame>;
}
