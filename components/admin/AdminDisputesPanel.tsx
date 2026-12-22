"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { useAdminReadOnly } from "@/lib/hooks/useAdmin";
import { useAdminDisputes, type AdminDispute } from "@/lib/hooks/useDisputes";
import { EmptyState, ErrorState, Notice } from "@/components/shared/States";
import { StatusLabel } from "@/components/shared/StatusLabel";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatMoney } from "@/lib/money";
import { DISPUTE_TITLES } from "@/lib/rentals/outcomes";
import { todayKey } from "@/lib/utils/calendar";
import { formatDate, formatDateRange, formatDateTime } from "@/lib/utils/format";
import { cn } from "@/lib/utils";
import { decidedWords, DisputeDecision, ownerName } from "./DisputeDecision";
import { useAdminParams } from "./params";
import { RentalDays } from "./RentalTrack";
import { DisputesSkeleton } from "./skeletons";
import { elapsed } from "./words";

// As many as the server sends at once.
const SHOWN = 100;

function openedBy({ openedById, rental }: AdminDispute) {
  if (!openedById) return "UniShare, because nobody answered in time";
  if (openedById === rental.renterId) return `the renter, ${rental.renter.fullName}`;
  if (openedById === rental.ownerId) return `the owner, ${rental.owner.fullName}`;
  return "an admin";
}

const linked =
  "underline decoration-outline underline-offset-4 text-on-surface hover:decoration-current";

/** One person's side: how to reach them, and what they said at the return. */
function Side({
  role,
  name,
  email,
  phone,
  answer,
}: {
  role: string;
  name: string;
  email: string;
  phone: string | null;
  /** Null before the item came back, when nobody was asked yet. */
  answer: { verdict: "OK" | "PROBLEM" | null; note: string | null; photo: string | null } | null;
}) {
  return (
    <div className="min-w-0 space-y-3">
      <div className="text-body-sm">
        <h4 className="text-body-sm font-semibold break-words text-on-surface">
          {name} <span className="font-normal text-on-surface-variant">({role})</span>
        </h4>
        <a href={`mailto:${email}`} className={cn(linked, "block w-fit max-w-full py-1 break-all")}>
          {email}
        </a>
        {phone ? (
          <a href={`tel:${phone}`} className={cn(linked, "block w-fit py-1 tabular")}>
            {phone}
          </a>
        ) : (
          <p className="py-1 text-on-surface-variant">No phone number</p>
        )}
      </div>
      {answer && (
        <div className="space-y-2 text-body-sm">
          {answer.verdict === null ? (
            <StatusLabel label="Didn't answer about the return" tone="closed" className="whitespace-normal" />
          ) : answer.verdict === "OK" ? (
            <StatusLabel label="Says the return was fine" tone="good" className="whitespace-normal" />
          ) : (
            <StatusLabel label="Reports a problem" tone="problem" className="whitespace-normal" />
          )}
          {answer.note && <p className="break-words text-on-surface">“{answer.note}”</p>}
          {answer.photo && (
            <a
              href={answer.photo}
              target="_blank"
              rel="noreferrer"
              className="block w-fit overflow-hidden rounded-md border border-outline"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={answer.photo}
                alt={`Photo from ${name}. Opens in a new tab.`}
                loading="lazy"
                className="max-h-56 w-full max-w-72 bg-surface-container object-cover"
              />
            </a>
          )}
        </div>
      )}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-6 py-1.5">
      <dt className="text-on-surface-variant">{label}</dt>
      <dd className="text-right text-on-surface">{children}</dd>
    </div>
  );
}

function Evidence({ dispute }: { dispute: AdminDispute }) {
  const { rental } = dispute;
  const returned = rental.returnedAt !== null;
  // A reported problem opens the dispute with the same words. Say them once.
  const own = (note: string | null) => (note === dispute.notes ? null : note);
  // Late days only make sense once the item changed hands.
  const outUntil = !rental.handoverAt
    ? null
    : rental.returnedAt
      ? todayKey(new Date(rental.returnedAt))
      : dispute.status === "OPEN"
        ? todayKey()
        : null;
  return (
    <div className="min-w-0 space-y-6">
      <div className="space-y-1">
        <h3 className="text-on-surface">What happened</h3>
        <p className="max-w-[65ch] text-body-md break-words text-on-surface">{dispute.notes}</p>
        <p className="text-body-sm text-on-surface-variant">
          Opened by {openedBy(dispute)}, {formatDateTime(dispute.createdAt)}
        </p>
      </div>

      <div className="grid gap-6 border-t border-outline pt-5 sm:grid-cols-2">
        <Side
          role="renter"
          name={rental.renter.fullName}
          email={rental.renter.email}
          phone={rental.renter.phone}
          answer={
            returned
              ? {
                  verdict: rental.renterCondition,
                  note: own(rental.renterConditionNote),
                  photo: rental.renterConditionPhotoUrl,
                }
              : null
          }
        />
        <Side
          role={rental.item.ownerType === "PLATFORM" ? "UniShare's item" : "owner"}
          name={rental.owner.fullName}
          email={rental.owner.email}
          phone={rental.owner.phone}
          answer={
            returned
              ? {
                  verdict: rental.ownerCondition,
                  note: own(rental.ownerConditionNote),
                  photo: rental.ownerConditionPhotoUrl,
                }
              : null
          }
        />
      </div>

      <div className="border-t border-outline pt-5">
        <h3 className="mb-3 text-on-surface">The rental</h3>
        <RentalDays startDate={rental.startDate} endDate={rental.endDate} outUntil={outUntil} />
        <dl className="mt-3 text-body-sm">
          <Fact label="Agreed days">{formatDateRange(rental.startDate, rental.endDate)}</Fact>
          <Fact label="Handed over">
            {rental.handoverAt ? formatDateTime(rental.handoverAt) : "Not confirmed"}
          </Fact>
          <Fact label="Returned">
            {rental.returnedAt ? formatDateTime(rental.returnedAt) : "Not recorded"}
          </Fact>
          <Fact label="Deposit paid">
            <span className="font-semibold tabular">{formatMoney(rental.deposit)}</span>
          </Fact>
        </dl>
        <Link
          href={`/rentals/${rental.id}`}
          className={cn(linked, "mt-1 inline-flex min-h-11 items-center text-body-sm")}
        >
          Open the rental and its history
        </Link>
      </div>
    </div>
  );
}

/** What was decided, by whom and why. */
function Decided({ dispute }: { dispute: AdminDispute }) {
  return (
    <div className="space-y-3">
      <h3 className="text-on-surface">The decision</h3>
      <div className="space-y-3 border-y border-outline py-4 text-body-sm">
        {dispute.resolution && (
          <p className="font-medium break-words text-on-surface">
            {decidedWords(dispute.resolution, dispute)}
          </p>
        )}
        {dispute.reason && <p className="break-words text-on-surface">“{dispute.reason}”</p>}
        <p className="text-on-surface-variant">
          {dispute.resolvedBy ?? "An admin"}
          {dispute.resolvedAt && `, ${formatDateTime(dispute.resolvedAt)}`}
        </p>
      </div>
    </div>
  );
}

function Dispute({
  dispute,
  startsOpen,
  readOnly,
  focusAfter,
}: {
  dispute: AdminDispute;
  startsOpen: boolean;
  readOnly: boolean;
  focusAfter: () => HTMLElement | null;
}) {
  const [open, setOpen] = useState(startsOpen);
  const { rental } = dispute;
  const decided = dispute.status === "RESOLVED";
  const body = `dispute-${dispute.id}`;
  return (
    <li>
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={body}
          onClick={() => setOpen((o) => !o)}
          className="flex w-full items-center gap-4 py-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:justify-between sm:gap-6">
            <span className="min-w-0">
              <span className="block text-h3 text-on-surface">{DISPUTE_TITLES[dispute.kind]}</span>
              <span className="block text-body-sm font-normal break-words text-on-surface-variant">
                {rental.item.name}, {rental.renter.fullName} and {ownerName(rental)}
              </span>
            </span>
            <span className="block shrink-0 text-body-sm font-medium text-on-surface">
              {decided
                ? dispute.resolvedAt && `Decided ${formatDate(dispute.resolvedAt)}`
                : `Open for ${elapsed(dispute.createdAt)}`}
            </span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn("size-4 shrink-0 text-on-surface-variant", open && "rotate-180")}
          />
        </button>
      </h2>
      {/* Stays mounted when closed, so a half-written decision is kept. */}
      <div
        id={body}
        hidden={!open}
        className="grid gap-8 border-t border-outline-variant pt-5 pb-8 [&[hidden]]:hidden lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-12"
      >
        <Evidence dispute={dispute} />
        <div className="max-lg:border-t max-lg:border-outline max-lg:pt-6 lg:sticky lg:top-6 lg:self-start">
          {decided ? (
            <Decided dispute={dispute} />
          ) : (
            <DisputeDecision dispute={dispute} readOnly={readOnly} focusAfter={focusAfter} />
          )}
        </div>
      </div>
    </li>
  );
}

function DisputeList({
  status,
  focusAfter,
}: {
  status: "OPEN" | "RESOLVED";
  focusAfter: () => HTMLElement | null;
}) {
  const { data: disputes, isPending, isError, isFetching, refetch } = useAdminDisputes(status);
  const readOnly = useAdminReadOnly();
  if (isPending) return <DisputesSkeleton />;
  if (!disputes) {
    return (
      <ErrorState
        title="The disputes didn't load"
        description="Some may be waiting for a decision. Try again."
        onRetry={() => refetch()}
        retrying={isFetching}
      />
    );
  }
  if (disputes.length === 0) {
    return status === "OPEN" ? (
      <EmptyState
        title="No disputes to decide"
        description="One opens when the renter and the owner disagree, or when an item doesn't come back."
      />
    ) : (
      <EmptyState title="Nothing decided yet" description="Your decisions and their reasons are kept here." />
    );
  }
  return (
    <>
      {isError && (
        <Notice tone="warning" className="mb-4">
          The last refresh failed, so this may be out of date.
        </Notice>
      )}
      <ul className="-mt-2 divide-y divide-outline border-b border-outline">
        {disputes.map((dispute, i) => (
          <Dispute
            key={dispute.id}
            dispute={dispute}
            startsOpen={i === 0}
            readOnly={readOnly}
            focusAfter={focusAfter}
          />
        ))}
      </ul>
      {disputes.length === SHOWN && (
        <p className="mt-4 text-body-sm text-on-surface-variant">
          {status === "OPEN"
            ? `These are the ${SHOWN} oldest. More show up as you decide.`
            : `These are the latest ${SHOWN}.`}
        </p>
      )}
    </>
  );
}

/** Disputes for admins to decide (H5, H6, C4), and the ones already decided. */
export function AdminDisputesPanel() {
  const { get, set } = useAdminParams();
  const tab = get("show") === "decided" ? "decided" : "open";
  const panel = useRef<HTMLDivElement>(null);
  return (
    <Tabs
      className="flex-col"
      value={tab}
      onValueChange={(next) => set({ show: next === "decided" ? "decided" : null }, "push")}
    >
      <TabsList>
        <TabsTrigger value="open">To decide</TabsTrigger>
        <TabsTrigger value="decided">Decided</TabsTrigger>
      </TabsList>
      <TabsContent ref={panel} value={tab} className="focus-visible:outline-2 focus-visible:outline-offset-4">
        <DisputeList
          key={tab}
          status={tab === "open" ? "OPEN" : "RESOLVED"}
          focusAfter={() => panel.current}
        />
      </TabsContent>
    </Tabs>
  );
}
