import type { Metadata } from "next";
import { connection } from "next/server";
import { PAGE_SIZE, readFilters } from "@/components/items/browse";
import { BrowseHeader } from "@/components/items/BrowseHeader";
import { ItemsList } from "@/components/items/ItemsList";
import { getItems } from "@/lib/items";

export const metadata: Metadata = {
  title: "Browse gear",
  description:
    "Cameras, calculators, furniture, event kit and more, for rent by the day at campuses in Addis Ababa. See the price and the free days without an account.",
};

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ItemsPage({ searchParams }: Props) {
  // The catalogue is live, so it is read for each request and never prerendered.
  await connection();
  const params = await searchParams;
  const filters = readFilters((key) => [params[key]].flat()[0]);

  // Reads the database directly. Calling our own API from here would only add
  // a request that can fail.
  const initialData = await getItems({ ...filters, limit: PAGE_SIZE });

  return (
    <>
      <BrowseHeader />
      <ItemsList initialData={initialData} initialFilters={filters} />
    </>
  );
}
