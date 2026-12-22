import type { Metadata } from "next";
import { EditListing } from "@/components/items/EditListing";

export const metadata: Metadata = {
  // The item layout above has its own title, which ends the "| UniShare" template.
  title: { absolute: "Edit listing | UniShare" },
  robots: { index: false, follow: false },
};

export default function EditItemPage() {
  return <EditListing />;
}
