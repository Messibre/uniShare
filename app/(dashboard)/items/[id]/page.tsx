import { Suspense } from "react";
import { connection } from "next/server";
import { ItemPage } from "@/components/items/ItemPage";

// The layout's title is read from the database, so Next wants this page marked as
// dynamic too. This does it without holding back the page shell (Next's documented fix).
async function Connection() {
  await connection();
  return null;
}

export default function Page() {
  return (
    <>
      <ItemPage />
      <Suspense>
        <Connection />
      </Suspense>
    </>
  );
}
