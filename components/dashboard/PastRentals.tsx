"use client";

import { useState } from "react";
import Link from "next/link";
import { refundOf } from "@/components/rentals/turn";
import { StatusLabel } from "@/components/shared/StatusLabel";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import { rentalStatus } from "@/lib/rentals/labels";
import { formatDateRange } from "@/lib/utils/format";
import { otherName, type Row } from "./needs";

const SHOWN = 5;

/** Finished rentals: the newest few, and the rest on request. */
export function PastRentals({ rows, hidden }: { rows: Row[]; hidden: number }) {
  const [all, setAll] = useState(false);
  if (rows.length === 0) return null;
  const shown = all ? rows : rows.slice(0, SHOWN);
  return (
    <section aria-labelledby="past">
      <h2 id="past">Past rentals</h2>
      <ul className="mt-3 divide-y divide-outline border-y border-outline">
        {shown.map((row) => {
          const { rental, turn } = row;
          const { label, tone } = rentalStatus(turn.status);
          const refund = refundOf(rental);
          return (
            <li
              key={rental.id}
              className="group relative grid gap-x-6 gap-y-0.5 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
            >
              <div className="min-w-0">
                <Link
                  href={`/rentals/${rental.id}`}
                  className="block truncate text-label-md text-on-surface after:absolute after:inset-0 group-hover:underline"
                >
                  {rental.item?.name ?? "Rental"}
                </Link>
                <p className="truncate text-body-sm text-on-surface-variant">
                  {formatDateRange(rental.startDate, rental.endDate)},{" "}
                  {turn.viewer === "RENTER" ? "from" : "to"} {otherName(row)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 sm:justify-end">
                {refund && !refund.sent && (
                  <span className="text-body-sm text-on-surface-variant tabular">
                    {formatMoney(refund.amount)} goes back
                    {turn.viewer === "RENTER" ? " to you" : " to the renter"}
                  </span>
                )}
                <StatusLabel label={label} tone={tone} />
              </div>
            </li>
          );
        })}
      </ul>
      {rows.length > SHOWN && !all && (
        <Button variant="outline" className="mt-4" onClick={() => setAll(true)}>
          Show all {rows.length}
        </Button>
      )}
      {(all || rows.length <= SHOWN) && hidden > 0 && (
        <p className="mt-3 text-body-sm text-on-surface-variant">
          Only your newest 100 rentals on each side are listed here.
        </p>
      )}
    </section>
  );
}
