"use client";

import { useState } from "react";
import { Receipt } from "lucide-react";
import { useAdminRentals } from "@/lib/hooks/useAdmin";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { getRentalStatusColor } from "@/lib/utils/status";
import { RENTAL_STATUSES } from "@/lib/utils/constants";
import {
  LoadMore,
  SearchBox,
  SortSelect,
  useDebouncedSearch,
} from "@/components/admin/AdminListControls";

const STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  ...RENTAL_STATUSES.map((s) => ({
    value: s,
    label: (s.charAt(0) + s.slice(1).toLowerCase()).replace(/_/g, " "),
  })),
];

const SORTS = [
  { value: "createdAt:desc", label: "Newest first" },
  { value: "createdAt:asc", label: "Oldest first" },
  { value: "startDate:desc", label: "Latest start" },
  { value: "totalPrice:desc", label: "Highest total" },
];

export function AdminRentalsPanel({
  initialStatus = "all",
}: {
  initialStatus?: string;
}) {
  const [status, setStatus] = useState<string>(initialStatus);
  const { input, setInput, search } = useDebouncedSearch();
  const [sort, setSort] = useState(SORTS[0].value);
  const query = useAdminRentals({
    status: status === "all" ? undefined : status,
    search,
    sort,
  });
  const { isLoading } = query;
  const rentals = query.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SearchBox
          value={input}
          onChange={setInput}
          label="Search rentals"
          placeholder="Search by item, renter or owner"
        />
        <div className="flex flex-wrap items-center gap-3">
          <Select
            items={STATUS_OPTIONS}
            value={status}
            onValueChange={(value) => setStatus(value ?? "all")}
          >
            <SelectTrigger className="w-40" aria-label="Filter by status">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              {STATUS_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <SortSelect value={sort} onChange={setSort} options={SORTS} />
        </div>
      </div>

      {isLoading ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : rentals.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-outline-variant bg-surface-container-low py-16 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-container text-on-surface-variant">
            <Receipt className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="text-body-md text-on-surface-variant">
            No rentals match your filters.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-outline-variant bg-surface shadow-[var(--shadow-level-1)]">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead>Renter</TableHead>
                <TableHead>Owner</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Dates</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rentals.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium text-on-surface">
                    {r.item?.name || "Unknown"}
                  </TableCell>
                  <TableCell className="text-on-surface-variant">
                    {r.renter?.fullName || "Unknown"}
                  </TableCell>
                  <TableCell className="text-on-surface-variant">
                    {r.owner?.fullName || "Unknown"}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={getRentalStatusColor(r.status)}
                    >
                      {r.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums text-on-surface">
                    {formatMoney(r.totalPrice)}
                  </TableCell>
                  <TableCell className="text-label-sm text-on-surface-variant">
                    {formatDate(r.startDate)} → {formatDate(r.endDate)}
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
