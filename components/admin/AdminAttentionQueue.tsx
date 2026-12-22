"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useAdminAttention, type AdminAttention, type QueueGroup } from "@/lib/hooks/useAdmin";
import { ErrorState, Notice } from "@/components/shared/States";
import { formatTimeLeft } from "@/lib/utils/format";
import { ListLink, type OpenList } from "./ListLink";
import { QueueSkeleton } from "./skeletons";
import { count, elapsed } from "./words";

type Group = {
  key: QueueGroup;
  what: [one: string, many: string];
  /** A list on this page, or another page. */
  to: { list: string } | { href: string };
  when: (at: string) => string;
};

/** The admins' own work. What waits for someone else is only mentioned below. */
const GROUPS: Group[] = [
  {
    key: "platformRequests",
    what: ["request for UniShare gear", "requests for UniShare gear"],
    to: { list: "tab=rentals&status=platform" },
    // B2: 24 hours, then the request expires.
    when: (at) => (new Date(at).getTime() <= Date.now() ? "Time is up" : `Expires ${formatTimeLeft(at)}`),
  },
  {
    key: "overdueRentals",
    what: ["rental is late", "rentals are late"],
    to: { list: "tab=rentals&status=OVERDUE" },
    when: (at) => `Due back ${elapsed(at)} ago`,
  },
  {
    key: "openDisputes",
    what: ["dispute to decide", "disputes to decide"],
    to: { href: "/admin/disputes" },
    when: (at) => `Open for ${elapsed(at)}`,
  },
  {
    key: "refundsOwed",
    what: ["refund to send", "refunds to send"],
    to: { href: "/admin/money" },
    when: (at) => `Owed for ${elapsed(at)}`,
  },
  {
    key: "payoutsOwed",
    what: ["payout to send", "payouts to send"],
    to: { href: "/admin/money" },
    when: (at) => `Owed for ${elapsed(at)}`,
  },
];

/** The groups with something in them, the oldest deadline first. */
export function waitingGroups(data: AdminAttention) {
  const due = (g: Group) => data.oldest[g.key]?.at ?? "";
  return GROUPS.filter((g) => data[g.key] > 0).sort((a, b) => due(a).localeCompare(due(b)));
}

const ROW =
  "group -mx-3 flex items-center gap-4 rounded-md px-3 py-3.5 text-on-surface transition-colors hover:bg-surface-container-low hover:no-underline sm:gap-5";

export function AdminAttentionQueue({ onOpen }: { onOpen: OpenList }) {
  const { data, isPending, isError, isFetching, refetch } = useAdminAttention();

  if (isPending) return <QueueSkeleton />;
  if (!data) {
    return (
      <ErrorState
        title="The queue didn't load"
        description="Something may be waiting. Try again before you go."
        onRetry={() => refetch()}
        retrying={isFetching}
      />
    );
  }

  const groups = waitingGroups(data);
  return (
    <section aria-label="Waiting for an admin">
      {isError && (
        <Notice tone="warning" className="mb-4">
          The last check failed, so this may be out of date.
        </Notice>
      )}
      {groups.length === 0 ? (
        <p className="border-y border-outline py-5 text-on-surface-variant">
          New requests for UniShare gear, late rentals, disputes and money to send show up here.
        </p>
      ) : (
        <ul className="divide-y divide-outline border-y border-outline">
          {groups.map((group) => {
            const n = data[group.key];
            const oldest = data.oldest[group.key];
            const body = (
              <>
                <span className="w-8 shrink-0 text-h1 tabular sm:w-10">{n.toLocaleString("en-US")}</span>{" "}
                <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:justify-between sm:gap-6">
                  <span className="min-w-0">
                    <span className="block text-h3">{group.what[n === 1 ? 0 : 1]}</span>{" "}
                    {oldest && (
                      <span className="block text-body-sm text-on-surface-variant">
                        {n > 1 && "First: "}
                        {oldest.label}
                      </span>
                    )}
                  </span>{" "}
                  {oldest && (
                    <span className="block shrink-0 text-body-sm font-medium text-on-surface sm:text-right">
                      {group.when(oldest.at)}
                    </span>
                  )}
                </span>
                <ChevronRight
                  aria-hidden="true"
                  className="size-4 shrink-0 text-on-surface-variant group-hover:text-on-surface"
                />
              </>
            );
            return (
              <li key={group.key}>
                {"list" in group.to ? (
                  <ListLink search={group.to.list} onOpen={onOpen} className={ROW}>
                    {body}
                  </ListLink>
                ) : (
                  <Link href={group.to.href} className={ROW}>
                    {body}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <NotOurs data={data} onOpen={onOpen} />
    </section>
  );
}

/** Things an admin may want to know, that are someone else's to do. */
function NotOurs({ data, onOpen }: { data: AdminAttention; onOpen: OpenList }) {
  const link =
    "flex min-h-11 items-center text-on-surface underline decoration-outline underline-offset-4 hover:decoration-current sm:min-h-9";
  const facts = [
    data.ownerRequests > 0 && (
      <ListLink key="owners" search="tab=rentals&status=owners" onOpen={onOpen} className={link}>
        {count(data.ownerRequests, "request waits for its owner", "requests wait for their owners")}
      </ListLink>
    ),
    data.unverifiedUsers > 0 && (
      <ListLink key="users" search="tab=users&status=unverified" onOpen={onOpen} className={link}>
        {count(data.unverifiedUsers, "user isn't verified", "users aren't verified")}
      </ListLink>
    ),
    data.failedPayments24h > 0 && (
      <span key="payments">
        {count(data.failedPayments24h, "payment")} failed in the last 24 hours
      </span>
    ),
  ].filter((fact) => fact !== false);
  if (facts.length === 0) return null;
  return (
    <div className="mt-4 text-body-sm text-on-surface-variant">
      <h2 className="text-body-sm font-normal">Not waiting for you:</h2>
      <ul className="flex flex-col sm:flex-row sm:flex-wrap sm:gap-x-5">
        {facts.map((fact) => (
          <li key={fact.key} className="flex min-h-11 items-center sm:min-h-9">
            {fact}
          </li>
        ))}
      </ul>
    </div>
  );
}
