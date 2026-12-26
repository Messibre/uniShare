"use client";

import { useId, useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  useAdminDeleteUser,
  useAdminUsers,
  useVerifyUser,
  type AdminUser,
} from "@/lib/hooks/useAdmin";
import { useAuthStore } from "@/lib/stores/auth-store";
import { FormField } from "@/components/shared/FormField";
import { StatusLabel } from "@/components/shared/StatusLabel";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { formatDate } from "@/lib/utils/format";
import { AdminList, ListToolbar, OptionSelect, SearchBox, useListState } from "./AdminListControls";
import { AdminCell, AdminRow, AdminTable } from "./AdminTable";
import { ConfirmDialog, type Confirmation } from "./ConfirmDialog";
import { listPanel } from "./params";
import { count } from "./words";

const FILTERS = [
  { value: "all", label: "All users" },
  { value: "verified", label: "Verified" },
  { value: "unverified", label: "Not verified" },
];
const SORTS = [
  { value: "createdAt:desc", label: "Newest first" },
  { value: "createdAt:asc", label: "Oldest first" },
  { value: "fullName:asc", label: "Name A to Z" },
  { value: "fullName:desc", label: "Name Z to A" },
];
const COLUMNS = [
  { label: "User" },
  { label: "Verification" },
  { label: "On the site" },
  { label: "Joined", className: "md:max-lg:hidden" },
  { label: "Actions", className: "text-right" },
];

type Ask = { kind: "verify" | "delete"; user: AdminUser };

function Verification({ user }: { user: AdminUser }) {
  const label = user.verification?.label ?? (user.isIdVerified ? "Verified" : "Not verified");
  // Verified is the normal state, so only the other one is marked.
  return user.isIdVerified ? label : <StatusLabel label={label} tone="waiting" />;
}

export function AdminUsersPanel({ readOnly = false }: { readOnly?: boolean }) {
  const list = useListState(SORTS, FILTERS);
  const query = useAdminUsers({
    search: list.q || undefined,
    sort: list.sort,
    isVerified: list.filter === "all" ? undefined : list.filter === "verified",
  });
  const me = useAuthStore((state) => state.user?.id);
  const verify = useVerifyUser();
  const remove = useAdminDeleteUser();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [reason, setReason] = useState("");
  const reasonId = useId();

  const open = (next: Ask) => {
    setReason("");
    setAsk(next);
  };

  const confirmation = ({ kind, user }: Ask): Confirmation => {
    if (kind === "delete") {
      const listings = user._count?.items ?? 0;
      const rentals = (user._count?.rentalsAsRenter ?? 0) + (user._count?.rentalsAsOwner ?? 0);
      return {
        title: `Delete ${user.fullName}'s account?`,
        description: `This is for ${user.email}. It can't be undone.`,
        children: (
          <ul className="list-disc space-y-1 pl-5 text-body-sm text-on-surface">
            <li>Their name, email and phone number are erased, and they are signed out.</li>
            <li>
              {listings === 0
                ? "They have no listings on the site."
                : listings === 1
                  ? "Their 1 listing is taken off the site."
                  : `Their ${listings} listings are taken off the site.`}
            </li>
            <li>Their payout account is erased. Send what you owe them first.</li>
            <li>
              {rentals === 0
                ? "They have no rentals."
                : `Their ${count(rentals, "rental")} and the payments stay, without their name.`}
            </li>
          </ul>
        ),
        confirm: "Delete account",
        saving: "Deleting…",
        destructive: true,
        onConfirm: async () => {
          await remove.mutateAsync(user.id);
          toast.success(`${user.fullName}'s account is deleted`);
        },
      };
    }
    const verified = !user.isIdVerified;
    return {
      title: verified ? `Verify ${user.fullName}?` : `Remove ${user.fullName}'s verification?`,
      description: verified
        ? `${user.email} can then list items, ask to rent and pay. Check their ID first.`
        : `${user.email} can't list items, ask to rent or pay any more. Fayda can't undo this, only an admin can. Their listings and rentals stay.`,
      children: (
        <FormField id={reasonId} label="Reason" hint="Kept in Activity, where every admin can read it.">
          {(control) => (
            <Textarea
              {...control}
              value={reason}
              maxLength={500}
              required
              onChange={(e) => setReason(e.target.value)}
            />
          )}
        </FormField>
      ),
      confirm: verified ? "Verify user" : "Remove verification",
      saving: "Saving…",
      destructive: !verified,
      disabled: !reason.trim(),
      onConfirm: async () => {
        await verify.mutateAsync({ userId: user.id, verified, reason: reason.trim() });
        toast.success(
          verified ? `${user.fullName} is verified` : `${user.fullName} is no longer verified`,
        );
      },
    };
  };

  return (
    <>
      <ListToolbar>
        <SearchBox
          value={list.q}
          onChange={list.setQ}
          label="Search users"
          placeholder="Name or email"
        />
        <OptionSelect
          label="Filter by verification"
          value={list.filter}
          onChange={list.setFilter}
          options={FILTERS}
        />
        <OptionSelect label="Sort users" value={list.sort} onChange={list.setSort} options={SORTS} />
      </ListToolbar>

      <AdminList
        query={query}
        noun={["user", "users"]}
        empty={{ title: "No users yet", description: "People show up here when they create an account." }}
        filtered={!!list.q || list.filter !== "all"}
        onClear={list.clear}
      >
        {(users) => (
          <AdminTable caption="Users" columns={COLUMNS}>
            {users.map((user) => (
              <AdminRow key={user.id}>
                <AdminCell header className="min-w-0 break-words">
                  <span className="block font-medium text-on-surface">
                    {user.fullName}
                    {(user.role === "ADMIN" || user.id === me) && (
                      <span className="font-normal text-on-surface-variant">
                        {user.id === me ? " (you, admin)" : " (admin)"}
                      </span>
                    )}
                  </span>
                  <span className="block break-all text-on-surface-variant">{user.email}</span>
                </AdminCell>
                <AdminCell>
                  <Verification user={user} />
                </AdminCell>
                <AdminCell className="text-on-surface-variant">
                  {count(user._count?.items ?? 0, "listing")}
                  <span className="whitespace-nowrap md:block max-md:before:content-[',_']">
                    rented {user._count?.rentalsAsRenter ?? 0}
                    {user._count?.rentalsAsOwner !== undefined && `, lent ${user._count.rentalsAsOwner}`}
                  </span>
                </AdminCell>
                <AdminCell
                  label="Joined"
                  className="whitespace-nowrap text-on-surface-variant md:max-lg:hidden"
                >
                  {formatDate(user.createdAt)}
                </AdminCell>
                <AdminCell>
                  <div className="flex gap-2 max-md:pt-1 md:justify-end">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={readOnly}
                      aria-label={
                        user.isIdVerified
                          ? `Unverify ${user.fullName}`
                          : `Verify ${user.fullName}`
                      }
                      onClick={() => open({ kind: "verify", user })}
                    >
                      {user.isIdVerified ? "Unverify" : "Verify"}
                    </Button>
                    {user.role !== "ADMIN" && (
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        disabled={readOnly}
                        aria-label={`Delete ${user.fullName}'s account`}
                        onClick={() => open({ kind: "delete", user })}
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    )}
                    {user.role === "ADMIN" && <span className="size-9 max-md:hidden" />}
                  </div>
                </AdminCell>
              </AdminRow>
            ))}
          </AdminTable>
        )}
      </AdminList>

      <ConfirmDialog
        subject={ask}
        onClose={() => setAsk(null)}
        // When the row leaves this list, its button can't take focus back.
        focusAfter={({ kind }) =>
          kind === "delete" || list.filter !== "all" ? listPanel() : null
        }
      >
        {confirmation}
      </ConfirmDialog>
    </>
  );
}
