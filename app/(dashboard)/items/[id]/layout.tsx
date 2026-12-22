import type { Metadata } from "next";
import { cache, Suspense } from "react";
import { connection } from "next/server";
import { JsonLd } from "@/components/shared/JsonLd";
import { itemJsonLd, itemMetadata } from "@/lib/item-seo";
import prisma from "@/lib/prisma";

type Props = { params: Promise<{ id: string }> };

const getItem = cache((id: string) =>
  prisma.item.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      description: true,
      imageUrl: true,
      pricePerDay: true,
      campusId: true,
      isDemo: true,
      isSynthetic: true,
      listingStatus: true,
    },
  }),
);

// The page itself is a client component, so its metadata lives here.
// Generated items stay out of search results, and so does an address with no
// public listing behind it, whose page can only say so.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return itemMetadata(await getItem((await params).id));
}

// The metadata reads the database for every request. Under Cache Components
// that is only allowed once the route is marked dynamic; connection() does
// that here without blocking the page shell (Next's documented fix).
async function ProductData({ params }: Props) {
  await connection();
  const data = itemJsonLd(await getItem((await params).id));
  return data && <JsonLd data={data} />;
}

export default function ItemLayout({ children, params }: Props & { children: React.ReactNode }) {
  return (
    <>
      {children}
      <Suspense>
        <ProductData params={params} />
      </Suspense>
    </>
  );
}
