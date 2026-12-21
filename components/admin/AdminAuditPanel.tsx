"use client";

import { History } from "lucide-react";
import { useAdminAudit } from "@/lib/hooks/useAdmin";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDateTime } from "@/lib/utils/format";

const ACTION_LABELS: Record<string, string> = {
  USER_VERIFY: "Verified a user",
  USER_UNVERIFY: "Unverified a user",
  USER_DELETE: "Deleted a user",
  ITEM_CREATE: "Created a platform item",
  ITEM_REMOVE: "Removed an item",
  ITEM_BLOCK_DATES: "Blocked dates for an item",
  ITEM_UNBLOCK_DATES: "Unblocked dates for an item",
  RENTAL_DELETE: "Deleted a rental",
  DISPUTE_RESOLVE: "Decided a dispute",
  REFUND_SEND: "Marked a refund sent",
  PAYOUT_BATCH: "Built a payout batch",
  PAYOUT_SEND: "Marked a payout sent",
};

function targetName(entry: {
  targetType: string;
  targetId: string;
  after: unknown;
}) {
  const name = (entry.after as { name?: unknown } | null)?.name;
  const kind =
    entry.targetType.charAt(0) + entry.targetType.slice(1).toLowerCase();
  return typeof name === "string"
    ? `${kind}: ${name}`
    : `${kind} ${entry.targetId}`;
}

export function AdminAuditPanel() {
  const { data: entries = [], isLoading } = useAdminAudit();

  if (isLoading) return <Skeleton className="h-64 w-full rounded-xl" />;

  if (entries.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-outline-variant bg-surface-container-low py-16 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-container text-on-surface-variant">
          <History className="h-6 w-6" aria-hidden="true" />
        </span>
        <p className="text-body-md text-on-surface-variant">
          No admin changes yet.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-label-sm text-on-surface-variant">
        The latest {entries.length} changes made by admins
      </p>
      <div className="overflow-hidden rounded-xl border border-outline-variant bg-surface shadow-[var(--shadow-level-1)]">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead>Admin</TableHead>
              <TableHead>Change</TableHead>
              <TableHead>Target</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries.map((e) => (
              <TableRow key={e.id}>
                <TableCell className="text-label-sm text-on-surface-variant">
                  {formatDateTime(e.createdAt)}
                </TableCell>
                <TableCell className="text-on-surface">
                  {e.admin.fullName}
                </TableCell>
                <TableCell className="font-medium text-on-surface">
                  {ACTION_LABELS[e.action] ?? e.action}
                </TableCell>
                <TableCell className="text-on-surface-variant">
                  {targetName(e)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
