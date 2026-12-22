"use client";

import { useAdminStats } from "@/lib/hooks/useAdmin";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ListLink, type OpenList } from "./ListLink";

/** The size of the site in one quiet strip. A number with a list on this page opens it. */
export function AdminNumbers({ onOpen }: { onOpen: OpenList }) {
  const { data, isPending, isFetching, refetch } = useAdminStats();

  if (!isPending && !data) {
    return (
      <p className="mt-10 flex flex-wrap items-center gap-3 text-body-sm text-on-surface-variant">
        The totals didn&apos;t load.
        <Button size="sm" variant="outline" disabled={isFetching} onClick={() => refetch()}>
          {isFetching ? "Trying again…" : "Try again"}
        </Button>
      </p>
    );
  }

  const line = "flex min-h-11 items-center gap-1.5 text-body-sm text-on-surface-variant";
  const numbers = [
    { key: "users", label: "users", value: data?.totalUsers, search: "tab=users" },
    { key: "rentals", label: "rentals", value: data?.totalRentals, search: "tab=rentals" },
    // Removed listings count too, so this isn't what Browse shows.
    { key: "items", label: "items listed so far", value: data?.totalItems },
    { key: "platform", label: "of them UniShare's", value: data?.platformItems, search: "tab=platform" },
  ];
  return (
    <ul aria-label="Totals" className="mt-10 flex flex-wrap gap-x-6">
      {numbers.map(({ key, label, value, search }) => {
        const body = (
          <>
            {value === undefined ? (
              <Skeleton className="h-4 w-6" />
            ) : (
              <span className="font-semibold tabular text-on-surface">{value.toLocaleString("en-US")}</span>
            )}{" "}
            {label}
          </>
        );
        return (
          <li key={key}>
            {search ? (
              <ListLink
                search={search}
                onOpen={onOpen}
                className={`${line} hover:text-on-surface hover:underline`}
              >
                {body}
              </ListLink>
            ) : (
              <span className={line}>{body}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
