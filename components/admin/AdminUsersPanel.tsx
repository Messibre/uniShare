"use client";

import { useState } from "react";
import { ShieldCheck, ShieldOff, Trash2, Users } from "lucide-react";
import {
  useAdminUsers,
  useVerifyUser,
  useAdminDeleteUser,
  type AdminUser,
} from "@/lib/hooks/useAdmin";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { formatDate } from "@/lib/utils/format";
import {
  LoadMore,
  SearchBox,
  SortSelect,
  useDebouncedSearch,
} from "@/components/admin/AdminListControls";

export type VerifiedFilter = "all" | "verified" | "pending";

const FILTERS: { value: VerifiedFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "verified", label: "Verified" },
  { value: "pending", label: "Pending" },
];

const SORTS = [
  { value: "createdAt:desc", label: "Newest first" },
  { value: "createdAt:asc", label: "Oldest first" },
  { value: "fullName:asc", label: "Name A–Z" },
  { value: "fullName:desc", label: "Name Z–A" },
];

type PendingAction = { kind: "verify" | "delete"; user: AdminUser };

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

// What the admin is about to do, in words, before they confirm it.
function confirmCopy({ kind, user }: PendingAction) {
  const who = `${user.fullName} (${user.email})`;
  if (kind === "delete") {
    const items = user._count?.items ?? 0;
    const rentals = user._count?.rentalsAsRenter ?? 0;
    return {
      title: `Remove ${user.fullName}?`,
      body: `This deletes the account of ${who} and cannot be undone. Their name, email and phone are erased and they are signed out everywhere. Their ${plural(items, "listed item")} are not removed and stay in the catalog. The ${plural(rentals, "rental")} they booked and their payments are kept for records.`,
      confirm: "Remove user",
    };
  }
  if (user.isIdVerified) {
    return {
      title: `Unverify ${user.fullName}?`,
      body: `${who} loses verified status and can no longer list new items, request rentals or pay. Their current listings and rentals stay as they are.`,
      confirm: "Unverify user",
    };
  }
  return {
    title: `Verify ${user.fullName}?`,
    body: `${who} is marked as ID-verified and can then list items, request rentals and pay.`,
    confirm: "Verify user",
  };
}

export function AdminUsersPanel({
  readOnly = false,
  initialFilter = "all",
}: {
  readOnly?: boolean;
  initialFilter?: VerifiedFilter;
}) {
  const { input, setInput, search } = useDebouncedSearch();
  const [filter, setFilter] = useState<VerifiedFilter>(initialFilter);
  const [sort, setSort] = useState(SORTS[0].value);

  const query = useAdminUsers({
    search,
    sort,
    isVerified: filter === "all" ? undefined : filter === "verified",
  });
  const { isLoading } = query;
  const verifyUser = useVerifyUser();
  const deleteUser = useAdminDeleteUser();
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [reason, setReason] = useState("");
  const copy = pending ? confirmCopy(pending) : null;
  const needsReason = pending?.kind === "verify" && !reason.trim();

  const ask = (action: PendingAction) => {
    setReason("");
    setPending(action);
  };

  const handleConfirm = () => {
    if (!pending) return;
    const { kind, user } = pending;
    setPending(null);
    if (kind === "delete") handleDelete(user.id, user.fullName);
    else handleVerify(user.id, !user.isIdVerified, reason.trim());
  };

  const handleVerify = async (userId: string, verified: boolean, reason: string) => {
    try {
      await verifyUser.mutateAsync({ userId, verified, reason });
      toast.success(verified ? "User verified" : "User unverified");
    } catch {
      toast.error("Failed to update verification");
    }
  };

  const handleDelete = async (userId: string, name: string) => {
    try {
      await deleteUser.mutateAsync(userId);
      toast.success(`${name} removed`);
    } catch {
      toast.error("Failed to remove user");
    }
  };

  const users = query.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SearchBox
          value={input}
          onChange={setInput}
          label="Search users"
          placeholder="Search by name or email"
        />
        <div className="flex flex-wrap items-center gap-3">
          <div
            className="inline-flex rounded-full border border-outline-variant bg-surface-container-low p-1"
            role="group"
            aria-label="Filter by verification status"
          >
            {FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                onClick={() => setFilter(f.value)}
                aria-pressed={filter === f.value}
                className={`rounded-full px-3 py-1 text-label-sm font-medium transition-colors ${
                  filter === f.value
                    ? "bg-primary-container text-on-primary-container"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <SortSelect value={sort} onChange={setSort} options={SORTS} />
        </div>
      </div>

      {isLoading ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : users.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-outline-variant bg-surface-container-low py-16 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-container text-on-surface-variant">
            <Users className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="text-body-md text-on-surface-variant">
            No users match your filters.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-outline-variant bg-surface shadow-[var(--shadow-level-1)]">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Role</TableHead>
                <TableHead className="text-center">Items</TableHead>
                <TableHead className="text-center">Rentals</TableHead>
                <TableHead>Joined</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((u) => (
                <TableRow key={u.id}>
                  <TableCell>
                    <div className="flex flex-col">
                      <span className="font-medium text-on-surface">
                        {u.fullName}
                      </span>
                      <span className="text-label-sm text-on-surface-variant">
                        {u.email}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={
                        u.role === "ADMIN"
                          ? "border-primary/30 text-primary"
                          : "border-outline-variant text-on-surface-variant"
                      }
                    >
                      {u.role}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-center tabular-nums">
                    {u._count?.items ?? 0}
                  </TableCell>
                  <TableCell className="text-center tabular-nums">
                    {u._count?.rentalsAsRenter ?? 0}
                  </TableCell>
                  <TableCell className="text-label-sm text-on-surface-variant">
                    {formatDate(u.createdAt)}
                  </TableCell>
                  <TableCell>
                    {u.isIdVerified ? (
                      <Badge className="border-success/30 bg-success/15 text-success">
                        Verified
                      </Badge>
                    ) : (
                      <Badge className="border-warning/30 bg-warning/15 text-warning">
                        Pending
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5 border-outline text-on-surface"
                        onClick={() => ask({ kind: "verify", user: u })}
                        disabled={readOnly || verifyUser.isPending}
                      >
                        {u.isIdVerified ? (
                          <>
                            <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                            Unverify
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            Verify
                          </>
                        )}
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-on-surface-variant hover:text-error"
                        aria-label={`Remove ${u.fullName}`}
                        disabled={readOnly || u.role === "ADMIN"}
                        onClick={() => ask({ kind: "delete", user: u })}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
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

      <AlertDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{copy?.title}</AlertDialogTitle>
            <AlertDialogDescription>{copy?.body}</AlertDialogDescription>
          </AlertDialogHeader>
          {pending?.kind === "verify" && (
            <div className="space-y-1.5">
              <Label htmlFor="verify-reason">Reason (kept in the audit log)</Label>
              <Textarea
                id="verify-reason"
                value={reason}
                maxLength={500}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={
                pending?.kind === "delete"
                  ? "bg-error text-on-error hover:bg-error/90"
                  : undefined
              }
              disabled={needsReason}
              onClick={handleConfirm}
            >
              {copy?.confirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
