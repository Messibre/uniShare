import type { Metadata } from "next";
import { AdminFrame } from "@/components/admin/AdminFrame";

export const metadata: Metadata = { title: "Admin" };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminFrame>{children}</AdminFrame>;
}
