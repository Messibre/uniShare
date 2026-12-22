"use client";

import { useMemo } from "react";
import Link from "next/link";
import { dueText } from "@/components/rentals/due";
import { useNow } from "@/components/rentals/use-now";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { LinkButton } from "@/components/rentals/LinkButton";
import { useItems } from "@/lib/hooks/useItems";
import { useEarnings } from "@/lib/hooks/usePayouts";
import { useRentals } from "@/lib/hooks/useRentals";
import { useAuthStore } from "@/lib/stores/auth-store";
import { cn } from "@/lib/utils";
import { ROUTES } from "@/lib/utils/constants";
import { ActionRow } from "./ActionRow";
import { NeedsSkeleton } from "./DashboardSkeleton";
import { EarningsSlip } from "./EarningsSlip";
import { Listings } from "./Listings";
import { sortRentals, type Row } from "./needs";
import { PastRentals } from "./PastRentals";
import { RentalBoard } from "./RentalBoard";

const LIMIT = 100;

export function DashboardContent() {
  const user = useAuthStore((s) => s.user);
  const now = useNow();
  // One list per side, so each shows only the viewer's own role.
  const booked = useRentals({ as: "renter", limit: LIMIT });
  const incoming = useRentals({ as: "owner", limit: LIMIT });
  const items = useItems({ mine: true, limit: 50 });
  const earnings = useEarnings();

  const mine = useMemo(
    () => (user ? sortRentals(booked.data?.rentals ?? [], user, now) : null),
    [booked.data, user, now],
  );
  const theirs = useMemo(
    () => (user ? sortRentals(incoming.data?.rentals ?? [], user, now) : null),
    [incoming.data, user, now],
  );

  const rentalsLoading = !user || booked.isPending || incoming.isPending;
  const rentalsFailed = booked.isError || incoming.isError;
  const listed = items.data?.items ?? [];
  const earned = (earnings.data?.earnings.owed ?? 0) + (earnings.data?.earnings.paid ?? 0);
  const noRentals = booked.data?.rentals.length === 0 && incoming.data?.rentals.length === 0;
  const restLoading = items.isPending || earnings.isPending;
  const isNew = noRentals && !restLoading && items.isSuccess && listed.length === 0 && earned === 0;
  // Each part waits for the one above it, so nothing moves once it is drawn.
  // Someone with no rentals may be new, and gets another page.
  const waiting = rentalsLoading || (noRentals && restLoading);

  if (isNew) return <FirstStep verified={user!.isIdVerified} />;

  const due = (r: Row) => r.turn.due?.at.getTime() ?? Infinity;
  const needs = [...(mine?.needs ?? []), ...(theirs?.needs ?? [])].sort((a, b) => due(a) - due(b));
  const open = [...(mine?.open ?? []), ...(theirs?.open ?? [])];
  const past = [...(mine?.past ?? []), ...(theirs?.past ?? [])].sort(
    (a, b) => Date.parse(b.rental.updatedAt) - Date.parse(a.rental.updatedAt),
  );
  const next = open
    .filter((r) => !needs.includes(r) && due(r) > now && due(r) < Infinity)
    .sort((a, b) => due(a) - due(b))[0];
  const hidden =
    Math.max(0, (booked.data?.pagination?.total ?? 0) - LIMIT) +
    Math.max(0, (incoming.data?.pagination?.total ?? 0) - LIMIT);
  const retryRentals = () => {
    if (booked.isError) void booked.refetch();
    if (incoming.isError) void incoming.refetch();
  };

  return (
    <>
      <PageHeader
        title="Dashboard"
        actions={
          <>
            <LinkButton href={ROUTES.ITEMS} variant="outline">
              Browse gear
            </LinkButton>
            <LinkButton href={ROUTES.CREATE_ITEM} variant="outline">
              List an item
            </LinkButton>
          </>
        }
      />

      <div className={cn("space-y-14", (waiting || restLoading) && "min-h-svh")}>
        {rentalsFailed && !rentalsLoading ? (
          <ErrorState
            title="Your rentals didn't load"
            description="Something may need you, but we can't see it now. Check your connection, then try again."
            onRetry={retryRentals}
            retrying={booked.isFetching || incoming.isFetching}
          />
        ) : (
          <>
            <section aria-labelledby="needs">
              <h2 id="needs">Needs you now</h2>
              {waiting ? (
                <NeedsSkeleton />
              ) : needs.length > 0 ? (
                <ul className="mt-3 divide-y divide-outline border-y border-outline">
                  {needs.map((row, i) => (
                    <ActionRow key={row.rental.id} row={row} now={now} first={i === 0} />
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-on-surface-variant">
                  Nothing right now.
                  {next && (
                    <>
                      {" "}
                      Next: <Link href={`/rentals/${next.rental.id}`}>{next.turn.headline}</Link>,{" "}
                      {next.rental.item?.name},{" "}
                      {dueText(next.turn.due!, now).left.replace(/^./, (c) => c.toLowerCase())}.
                    </>
                  )}
                </p>
              )}
            </section>

            {!waiting && (
              <section aria-labelledby="open">
                <h2 id="open">Open rentals</h2>
                <div className="mt-3">
                  <RentalBoard
                    now={now}
                    groups={[
                      {
                        title: "You rent from others",
                        rows: mine!.open,
                        empty: (
                          <>
                            You are not renting anything now.{" "}
                            <Link href={ROUTES.ITEMS}>Find something</Link>
                          </>
                        ),
                      },
                      {
                        title: "Others rent from you",
                        rows: theirs!.open,
                        empty:
                          listed.length > 0
                            ? "Nobody asked for your items yet. Requests appear here."
                            : "You list nothing yet, so nobody can ask.",
                      },
                    ]}
                  />
                </div>
              </section>
            )}
          </>
        )}

        {!waiting && !restLoading && (
          <div className="grid grid-cols-1 items-start gap-x-16 gap-y-14 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <section aria-labelledby="listings">
              <h2 id="listings" className="mb-3">
                Your listings
              </h2>
              {items.isError || !items.data ? (
                <ErrorState
                  title="Your listings didn't load"
                  onRetry={() => void items.refetch()}
                  retrying={items.isFetching}
                />
              ) : listed.length > 0 ? (
                <Listings items={listed} />
              ) : (
                <EmptyState
                  title="You list nothing yet"
                  description="You set the price and the deposit, and you say yes to each request."
                  action={
                    <LinkButton href={ROUTES.CREATE_ITEM} variant="outline">
                      List an item
                    </LinkButton>
                  }
                />
              )}
            </section>

            <section aria-labelledby="earnings">
              <h2 id="earnings" className="mb-3">
                Earnings
              </h2>
              {earnings.isError || !earnings.data ? (
                <ErrorState
                  title="Your earnings didn't load"
                  onRetry={() => void earnings.refetch()}
                  retrying={earnings.isFetching}
                />
              ) : (
                <EarningsSlip {...earnings.data} />
              )}
            </section>
          </div>
        )}

        {!waiting && !restLoading && !rentalsFailed && <PastRentals rows={past} hidden={hidden} />}
      </div>
    </>
  );
}

/** Someone with no rentals and no listings: the one step that gets them going. */
function FirstStep({ verified }: { verified: boolean }) {
  return (
    <>
      <PageHeader title="Dashboard" />
      {verified ? (
        <EmptyState
          title="Find something to rent"
          description="Ask for the days you need. It costs nothing until the owner says yes. Your rentals then appear here."
          action={
            <>
              <LinkButton href={ROUTES.ITEMS}>Browse gear</LinkButton>
              <LinkButton href={ROUTES.CREATE_ITEM} variant="outline">
                List an item
              </LinkButton>
            </>
          }
        />
      ) : (
        <EmptyState
          title="Get your account verified first"
          description="Only verified people can rent or list here. You can look around while you wait."
          action={
            <>
              <LinkButton href={`${ROUTES.PROFILE}#verification`}>Get verified</LinkButton>
              <LinkButton href={ROUTES.ITEMS} variant="outline">
                Browse gear
              </LinkButton>
            </>
          }
        />
      )}
    </>
  );
}
