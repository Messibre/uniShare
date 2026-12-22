"use client";

import { useState } from "react";
import { Boxes } from "lucide-react";
import { useAdminPlatformItems } from "@/lib/hooks/useAdmin";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate } from "@/lib/utils/format";
import { formatMoney } from "@/lib/money";
import {
  LoadMore,
  SearchBox,
  SortSelect,
  useDebouncedSearch,
} from "@/components/admin/AdminListControls";

// Only createdAt: the server pages 500k platform items by that index.
const SORTS = [
  { value: "createdAt:desc", label: "Newest first" },
  { value: "createdAt:asc", label: "Oldest first" },
];

export function AdminPlatformItemsPanel() {
  const { input, setInput, search } = useDebouncedSearch();
  const [sort, setSort] = useState(SORTS[0].value);
  const query = useAdminPlatformItems({ search, sort });
  const items = query.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SearchBox
          value={input}
          onChange={setInput}
          label="Search platform items"
          placeholder="Search by item name"
        />
        <SortSelect value={sort} onChange={setSort} options={SORTS} />
      </div>

      {query.isLoading ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-outline-variant bg-surface-container-low py-16 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-container text-on-surface-variant">
            <Boxes className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="text-body-md text-on-surface-variant">
            No platform items match your search.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-outline-variant bg-surface shadow-[var(--shadow-level-1)]">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Per day</TableHead>
                <TableHead>Added</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="font-medium text-on-surface">
                    {item.name}
                    {item.isSynthetic && (
                      <span className="ml-2 text-label-sm text-on-surface-variant">
                        (generated)
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-on-surface-variant">
                    {item.category}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{item.listingStatus}</Badge>
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-on-surface">
                    {formatMoney(item.pricePerDay)}
                  </TableCell>
                  <TableCell className="text-label-sm text-on-surface-variant">
                    {formatDate(item.createdAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <LoadMore
        hasNextPage={query.hasNextPage}
        isFetchingNextPage={query.isFetchingNextPage}
        fetchNextPage={query.fetchNextPage}
      />
    </div>
  );
}
