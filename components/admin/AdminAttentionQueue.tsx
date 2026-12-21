"use client";

import Link from "next/link";
import { AlertTriangle, ChevronRight, CircleCheck } from "lucide-react";
import { useAdminAttention } from "@/lib/hooks/useAdmin";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/utils/format";
import { formatMoney } from "@/lib/money";

function plural(count: number, one: string, many: string) {
  return `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
}

/** Things an admin should act on now, each opening the list that shows them. */
export function AdminAttentionQueue({
  onOpen,
}: {
  onOpen: (tab: "users" | "rentals", filter: string) => void;
}) {
  const { data, isLoading } = useAdminAttention();

  if (isLoading) return <Skeleton className="h-24 w-full rounded-xl" />;
  if (!data) return null;

  const links = [
    data.pendingRentals > 0 && {
      label: `${plural(data.pendingRentals, "request", "requests")} waiting for an answer`,
      open: () => onOpen("rentals", "REQUESTED"),
    },
    data.unverifiedUsers > 0 && {
      label: `${plural(data.unverifiedUsers, "user", "users")} not verified yet`,
      open: () => onOpen("users", "pending"),
    },
    data.overdueRentals > 0 && {
      label: `${plural(data.overdueRentals, "rental", "rentals")} overdue`,
      open: () => onOpen("rentals", "OVERDUE"),
    },
  ].filter((link) => link !== false);
  const quiet =
    links.length === 0 &&
    data.openDisputes === 0 &&
    data.needsRefund === 0 &&
    data.failedPayments24h === 0;
  const rowClass =
    "flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-body-md text-on-surface hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-primary";

  return (
    <section
      aria-labelledby="attention-heading"
      className="space-y-3 rounded-xl border border-outline-variant bg-surface p-5 shadow-[var(--shadow-level-1)]"
    >
      <h2
        id="attention-heading"
        className="flex items-center gap-2 text-h3 font-semibold text-on-surface"
      >
        {quiet ? (
          <CircleCheck className="h-5 w-5 text-success" aria-hidden="true" />
        ) : (
          <AlertTriangle className="h-5 w-5 text-warning" aria-hidden="true" />
        )}
        Needs attention
      </h2>

      {quiet ? (
        <p className="text-body-md text-on-surface-variant">
          Nothing needs your attention right now.
        </p>
      ) : (
        <ul className="space-y-2">
          {data.openDisputes > 0 && (
            <li>
              <Link href="/admin/disputes" className={rowClass}>
                <span>
                  {plural(data.openDisputes, "dispute", "disputes")} waiting for
                  a decision
                </span>
                <ChevronRight
                  className="h-4 w-4 text-on-surface-variant"
                  aria-hidden="true"
                />
              </Link>
            </li>
          )}
          {links.map((link) => (
            <li key={link.label}>
              <button
                type="button"
                onClick={link.open}
                className={rowClass}
              >
                <span>{link.label}</span>
                <ChevronRight
                  className="h-4 w-4 text-on-surface-variant"
                  aria-hidden="true"
                />
              </button>
            </li>
          ))}

          {data.needsRefund > 0 && (
            <li className="space-y-1 px-3 py-2">
              <p className="text-body-md font-medium text-error">
                {plural(data.needsRefund, "payment needs", "payments need")} a
                refund
              </p>
              <p className="text-label-sm text-on-surface-variant">
                Money arrived for a rental that was cancelled or already paid.
                Oldest first:
              </p>
              <ul className="space-y-0.5 text-label-sm text-on-surface-variant">
                {data.refunds.map((p) => (
                  <li key={p.id} className="tabular-nums">
                    {p.txRef} · {formatMoney(p.amount)} · {p.EndUser.fullName}{" "}
                    ({p.EndUser.email}) · {formatDate(p.createdAt)}
                  </li>
                ))}
              </ul>
            </li>
          )}

          {data.failedPayments24h > 0 && (
            <li className="px-3 py-2 text-body-md text-on-surface">
              {plural(data.failedPayments24h, "payment", "payments")} failed in
              the last 24 hours
            </li>
          )}
        </ul>
      )}
    </section>
  );
}
