"use client";

import Link from "next/link";
import { useAdminRentals, type AdminRental } from "@/lib/hooks/useAdmin";
import { rentalStatus, type Tone } from "@/lib/rentals/labels";
import {
  RENTAL_STATUSES,
  isPastDeadline,
  startOfUtcDay,
  type RentalStatus,
} from "@/lib/rentals/transitions";
import { StatusLabel } from "@/components/shared/StatusLabel";
import { formatMoney } from "@/lib/money";
import { formatDateRange } from "@/lib/utils/format";
import { AdminList, ListToolbar, OptionSelect, SearchBox, useListState } from "./AdminListControls";
import { AdminCell, AdminRow, AdminTable } from "./AdminTable";
import { RentalTrack, TrackKey, TrackScale } from "./RentalTrack";

// "platform" and "owners" are the requests someone can still answer, split by
// whose answer they need (B4).
const FILTERS = [
  { value: "all", label: "All rentals" },
  { value: "platform", label: "Requests for us" },
  { value: "owners", label: "Requests for owners" },
  ...RENTAL_STATUSES.map((status) => ({ value: status, label: rentalStatus(status).label })),
];
const SORTS = [
  { value: "createdAt:desc", label: "Newest first" },
  { value: "createdAt:asc", label: "Oldest first" },
  { value: "startDate:desc", label: "Latest start" },
  { value: "totalPrice:desc", label: "Highest total" },
];
const COLUMNS = [
  { label: "Rental", className: "md:w-[34%]" },
  { label: "Days", header: <TrackScale />, className: "md:w-[32%]" },
  { label: "State" },
  { label: "Total", className: "text-right" },
];

function serverFilter(filter: string) {
  if (filter === "all") return {};
  if (filter === "platform") return { status: "REQUESTED", ownerType: "PLATFORM" as const };
  if (filter === "owners") return { status: "REQUESTED", ownerType: "USER" as const };
  return { status: filter };
}

/** The state in words, ahead of the daily job that writes it down. */
function stateOf(rental: AdminRental): { label: string; tone: Tone } {
  const { status, createdAt, endDate } = rental;
  if (createdAt && isPastDeadline({ ...rental, status: status as RentalStatus, createdAt })) {
    return rentalStatus("EXPIRED");
  }
  if (status === "ACTIVE" && new Date(endDate) < startOfUtcDay(Date.now())) {
    return rentalStatus("OVERDUE");
  }
  return rentalStatus(status);
}

function payment({ payment, refundOwed, refundSent }: AdminRental) {
  if (refundOwed) return "Paid, refund to send";
  if (refundSent) return payment === "SUCCESS" ? "Paid, refund sent" : "Refund sent";
  if (payment === "SUCCESS") return "Paid";
  if (payment === "NEEDS_REFUND") return "Paid, needs a refund";
  if (payment === "PENDING") return "Payment started";
  if (payment === "FAILED") return "Payment failed";
  return "Not paid";
}

export function AdminRentalsPanel() {
  const list = useListState(SORTS, FILTERS);
  const query = useAdminRentals({
    ...serverFilter(list.filter),
    search: list.q || undefined,
    sort: list.sort,
  });

  return (
    <>
      <ListToolbar>
        <SearchBox
          value={list.q}
          onChange={list.setQ}
          label="Search rentals"
          placeholder="Item, renter or owner"
        />
        <OptionSelect
          label="Filter by state"
          value={list.filter}
          onChange={list.setFilter}
          options={FILTERS}
          className="md:w-52"
        />
        <OptionSelect label="Sort rentals" value={list.sort} onChange={list.setSort} options={SORTS} />
      </ListToolbar>

      <AdminList
        query={query}
        noun={["rental", "rentals"]}
        empty={{ title: "No rentals yet", description: "The first request shows up here." }}
        filtered={!!list.q || list.filter !== "all"}
        onClear={list.clear}
      >
        {(rentals) => (
          <AdminTable caption="Rentals" note={<TrackKey />} columns={COLUMNS}>
            {rentals.map((rental) => (
              <AdminRow key={rental.id}>
                <AdminCell header className="min-w-0">
                  <Link
                    href={`/rentals/${rental.id}`}
                    className="font-medium break-words text-on-surface underline decoration-outline underline-offset-4 hover:decoration-current max-md:flex max-md:min-h-11 max-md:items-center"
                  >
                    {rental.item?.name ?? "Unknown item"}
                  </Link>
                  <span className="block text-on-surface-variant md:mt-0.5">
                    {rental.renter?.fullName ?? "Unknown"} rents from{" "}
                    {rental.item?.ownerType === "PLATFORM"
                      ? "UniShare"
                      : (rental.owner?.fullName ?? "Unknown")}
                  </span>
                </AdminCell>
                <AdminCell>
                  <RentalTrack
                    status={rental.status}
                    startDate={rental.startDate}
                    endDate={rental.endDate}
                  />
                  <span className="mt-1 block text-label-sm font-normal text-on-surface-variant">
                    {formatDateRange(rental.startDate, rental.endDate)}
                  </span>
                </AdminCell>
                <AdminCell className="max-md:float-left">
                  <StatusLabel {...stateOf(rental)} />
                </AdminCell>
                <AdminCell className="text-right whitespace-nowrap">
                  <span className="block font-medium tabular text-on-surface">
                    {formatMoney(rental.totalPrice)}
                  </span>
                  <span className="block text-on-surface-variant">{payment(rental)}</span>
                </AdminCell>
              </AdminRow>
            ))}
          </AdminTable>
        )}
      </AdminList>
    </>
  );
}
