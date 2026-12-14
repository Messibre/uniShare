import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import prisma from "@/lib/prisma";

type Props = { params: Promise<{ id: string }> };

// The page itself is a client component, so its metadata lives here.
// Generated items stay out of search results.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const item = await prisma.item.findUnique({
    where: { id },
    select: { name: true, isSynthetic: true },
  });
  if (!item) return {};
  return item.isSynthetic
    ? { title: item.name, robots: { index: false, follow: false } }
    : { title: item.name };
}

// generateMetadata reads the database for every request. Under Cache
// Components that is only allowed once the route is marked dynamic; this
// marker does that without blocking the page shell (Next's documented fix).
async function Connection() {
  await connection();
  return null;
}

export default function ItemLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <Suspense>
        <Connection />
      </Suspense>
    </>
  );
}
