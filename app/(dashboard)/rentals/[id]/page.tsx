"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { DayTrack } from "@/components/rentals/DayTrack";
import { History } from "@/components/rentals/History";
import { Meeting } from "@/components/rentals/Meeting";
import { MoneyReceipt } from "@/components/rentals/MoneyReceipt";
import { splitMoves } from "@/components/rentals/moves";
import { OtherActions } from "@/components/rentals/OtherActions";
import { RentalSkeleton } from "@/components/rentals/RentalSkeleton";
import { Review } from "@/components/rentals/Review";
import { rentalTurn, type Viewer } from "@/components/rentals/turn";
import { TurnPanel } from "@/components/rentals/TurnPanel";
import { useNow } from "@/components/rentals/use-now";
import { PageHeader } from "@/components/shared/PageHeader";
import { SafeImage } from "@/components/shared/SafeImage";
import { Missing } from "@/components/shared/Missing";
import { ErrorState } from "@/components/shared/States";
import { LinkButton } from "@/components/rentals/LinkButton";
import { ApiError } from "@/lib/api-client";
import { useRental, type Rental } from "@/lib/hooks/useRentals";
import { useAuthStore } from "@/lib/stores/auth-store";
import { dayKey, daysBetween } from "@/lib/utils/calendar";
import { ROUTES } from "@/lib/utils/constants";
import { formatDateTime, formatDay, pluralize } from "@/lib/utils/format";

const BACK = { href: ROUTES.DASHBOARD, label: "Dashboard" };

export default function RentalDetailPage() {
  const id = useParams<{ id: string }>()?.id ?? "";
  const user = useAuthStore((s) => s.user);
  const { data: rental, dataUpdatedAt, isPending, error, refetch, isFetching } = useRental(id);

  if (rental && user) return <RentalView rental={rental} user={user} loadedAt={dataUpdatedAt} />;
  if (isPending || (rental && !user)) return <RentalSkeleton />;

  const missing = error instanceof ApiError && (error.status === 404 || error.status === 403);
  if (missing) {
    return (
      <Missing
        title="This rental isn't here"
        description="The link may be wrong, or the rental belongs to another account."
        href={ROUTES.DASHBOARD}
        action="Go to dashboard"
      />
    );
  }
  return (
    <ErrorState
      titleAs="h1"
      title="This rental didn't load"
      onRetry={() => void refetch()}
      retrying={isFetching}
      action={
        <LinkButton href={ROUTES.DASHBOARD} variant="ghost">Go to dashboard</LinkButton>
      }
    />
  );
}

/** "You rent this from Abel Tesfaye." */
function roleLine(rental: Rental, viewer: Viewer) {
  const renter = rental.renter?.fullName ?? "the renter";
  const owner =
    rental.item?.ownerType === "PLATFORM" ? "UniShare" : (rental.owner?.fullName ?? "the owner");
  switch (viewer) {
    case "RENTER":
      return `You rent this from ${owner}`;
    case "OWNER":
      return `You rent this to ${renter}`;
    case "PLATFORM":
      return `UniShare rents this to ${renter}`;
    case "ADMIN":
      return `${owner} rents this to ${renter}`;
  }
}

function RentalView({
  rental,
  user,
  loadedAt,
}: {
  rental: Rental;
  loadedAt: number;
  user: { id: string; role: string; phone?: string | null };
}) {
  // Never before the data: a deadline set just now must not read "24 hours 1 minute".
  const now = Math.max(useNow(), loadedAt);
  const turn = rentalTurn(rental, user, now);
  const { answer, others } = splitMoves(rental, user, turn, now);
  const days = Math.max(1, daysBetween(dayKey(rental.startDate), dayKey(rental.endDate)));

  return (
    <>
      <PageHeader
        back={BACK}
        title={
          <span className="flex items-center gap-3">
            <span className="size-14 shrink-0 overflow-hidden rounded-xl border border-outline">
              <SafeImage
                sizes="56px"
                src={rental.item?.imageUrl}
                alt=""
                category={rental.item?.category}
                className="size-full object-cover"
              />
            </span>
            <span className="min-w-0">{rental.item?.name ?? "Rental"}</span>
          </span>
        }
        description={
          <>
            {roleLine(rental, turn.viewer)}.{" "}
            <Link href={ROUTES.ITEM_DETAIL(rental.itemId)} className="whitespace-nowrap underline underline-offset-3">
              See the listing
            </Link>
          </>
        }
      />

      <TurnPanel rental={rental} turn={turn} answer={answer} now={now} />

      <section aria-labelledby="days" className="mt-10">
        <h2 id="days" className="sr-only">
          Days
        </h2>
        <DayTrack rental={rental} stage={turn.stage} now={now} />
        <dl className="mt-3 grid grid-cols-3 gap-x-4 gap-y-3 text-body-sm sm:flex sm:flex-wrap sm:gap-x-12">
          <Fact term="First day">{formatDay(rental.startDate)}</Fact>
          <Fact term="Return day">{formatDay(rental.endDate)}</Fact>
          <Fact term="Length">
            {pluralize(days, "day")}
          </Fact>
          {rental.handoverAt && (
            <Fact wide term="Handed over">{formatDateTime(rental.handoverAt)}</Fact>
          )}
          {rental.returnedAt && <Fact wide term="Returned">{formatDateTime(rental.returnedAt)}</Fact>}
          {rental.rescheduledAt && (
            <Fact wide term="Days moved">{formatDateTime(rental.rescheduledAt)}</Fact>
          )}
        </dl>
      </section>

      <div className="mt-12 grid grid-cols-1 items-start gap-x-16 gap-y-12 lg:grid-cols-2">
        <MoneyReceipt rental={rental} turn={turn} />
        <Meeting rental={rental} turn={turn} ownPhone={user.phone ?? ""} />
      </div>

      <div className="mt-12 space-y-12">
        <Review rental={rental} viewer={turn.viewer} />
        <OtherActions rental={rental} turn={turn} moves={others} now={now} />
        <History rental={rental} viewer={turn.viewer} />
      </div>
    </>
  );
}

function Fact({
  term,
  wide,
  children,
}: {
  term: string;
  /** Has a time too, so it takes a line of its own on a phone. */
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={wide ? "max-sm:col-span-3" : undefined}>
      <dt className="text-on-surface-variant">{term}</dt>
      <dd className="font-medium tabular">{children}</dd>
    </div>
  );
}
