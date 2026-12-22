import type { Metadata } from "next";
import { EditListing } from "@/components/items/EditListing";

export const metadata: Metadata = {
  title: "Edit listing",
  robots: { index: false, follow: false },
};

export default function EditItemPage() {
  return <EditListing />;
}
