import type { Dispute, Rental } from "@/lib/hooks/useRentals";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/utils/format";
import { rentalNames, type Names } from "./names";
import { priceOf } from "./payment-view";
import type { Viewer } from "./turn";

const ABOUT: Record<Dispute["kind"], string> = {
  HANDOVER: "the handover",
  NO_SHOW: "the second no-show",
  RETURN_CONDITION: "how the item came back",
  MISSING_ITEM: "the missing item",
};

/** What an admin decided, as money and days, for whoever reads it. */
function decision(d: Dispute, rental: Rental, names: Names) {
  const { deposit } = priceOf(rental);
  switch (d.resolution) {
    case "FULL_REFUND":
      return `The whole deposit goes back to ${names.renterInline}.`;
    case "PARTIAL_REFUND":
      return `${formatMoney(d.depositToLender ?? 0)} of the deposit goes to ${names.ownerInline}. The rest goes back to ${names.renterInline}.`;
    case "NO_REFUND":
      return `The whole deposit${deposit ? `, ${formatMoney(deposit)},` : ""} goes to ${names.ownerInline}.`;
    case "HANDED_OVER":
      return "The handover happened, so the rental goes on.";
    case "CANCELLED":
      return `The rental is cancelled. ${names.Renter} gets rent and deposit back.`;
    default:
      return "Decided.";
  }
}

/** Both sides' answers on the returned item, and what admins said about it. */
export function Review({ rental, viewer }: { rental: Rental; viewer: Viewer }) {
  const disputes = rental.disputes ?? [];
  if (!rental.returnedAt && disputes.length === 0) return null;
  const names = rentalNames(rental, viewer);
  // A report made with an answer is already written beside that answer.
  const told = rental.returnedAt
    ? [rental.renterConditionNote, rental.ownerConditionNote]
    : [];

  return (
    <section aria-labelledby="review">
      <h2 id="review">{rental.returnedAt ? "How the item came back" : "Review by an admin"}</h2>
      <div className="mt-3 divide-y divide-outline border-y border-outline">
        {rental.returnedAt && (
          <div className="grid grid-cols-1 gap-4 py-4 sm:grid-cols-2 sm:gap-8">
            <Answer
              who={names.Renter}
              verdict={rental.renterCondition}
              note={rental.renterConditionNote}
              photo={rental.renterConditionPhotoUrl}
            />
            <Answer
              who={names.Owner}
              verdict={rental.ownerCondition}
              note={rental.ownerConditionNote}
              photo={rental.ownerConditionPhotoUrl}
            />
          </div>
        )}
        {disputes.map((d) => (
          <div key={d.id} className="py-4 text-body-sm">
            <h3 className="text-body-md font-medium">
              {d.status === "OPEN"
                ? `An admin is looking at ${ABOUT[d.kind]}`
                : `An admin decided on ${ABOUT[d.kind]}`}
            </h3>
            {d.status === "RESOLVED" && (
              <p className="mt-1 max-w-[64ch]">
                {decision(d, rental, names)} {d.reason}
              </p>
            )}
            {!told.includes(d.notes) && (
              <p className="mt-1 max-w-[64ch] text-on-surface-variant">
                What was reported: {d.notes}
              </p>
            )}
            <p className="mt-1 text-label-sm font-normal text-on-surface-variant">
              {formatDateTime(d.resolvedAt ?? d.createdAt)}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

function Answer({
  who,
  verdict,
  note,
  photo,
}: {
  who: string;
  verdict?: "OK" | "PROBLEM" | null;
  note?: string | null;
  photo?: string | null;
}) {
  return (
    <div className="text-body-sm">
      <p>
        <span className="font-medium">{who}:</span>{" "}
        {verdict === "OK"
          ? "it is fine"
          : verdict === "PROBLEM"
            ? "there is a problem"
            : "no answer yet"}
      </p>
      {note && <p className="mt-1 text-pretty text-on-surface-variant">{note}</p>}
      {photo && (
        <a href={photo} target="_blank" rel="noreferrer" className="mt-2 block w-fit">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={photo}
            alt={`Photo from ${who === "You" ? "you" : who}`}
            loading="lazy"
            className="h-28 w-40 rounded-md border border-outline object-cover"
          />
        </a>
      )}
    </div>
  );
}
