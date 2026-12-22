"use client";

import Link from "next/link";

export type OpenList = (search: string) => void;

/**
 * A link to a list on this page. A plain click changes the address and moves
 * to the list; a new-tab click stays an ordinary link.
 */
export function ListLink({
  search,
  onOpen,
  className,
  children,
}: {
  search: string;
  onOpen: OpenList;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={`/admin?${search}`}
      className={className}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onOpen(search);
      }}
    >
      {children}
    </Link>
  );
}
