import type { Metadata } from "next";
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

export default function ItemLayout({ children }: { children: React.ReactNode }) {
  return children;
}
