import type { Metadata } from "next";
import { CreateListing } from "@/components/items/CreateListing";
import { PageHeader } from "@/components/shared/PageHeader";
import { ROUTES } from "@/lib/utils/constants";

export const metadata: Metadata = { title: "List an item" };

export default function CreateItemPage() {
  return (
    <>
      <PageHeader
        title="List an item"
        back={{ href: ROUTES.DASHBOARD, label: "Dashboard" }}
      />
      <CreateListing />
    </>
  );
}
