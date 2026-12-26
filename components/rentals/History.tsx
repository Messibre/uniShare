import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { Rental, StatusLog } from "@/lib/hooks/useRentals";
import { formatDate, formatDateTime } from "@/lib/utils/format";
import { rentalNames } from "./names";
import type { Viewer } from "./turn";

const TITLES: Record<string, string> = {
  REQUESTED: "Request sent",
  AWAITING_PAYMENT: "Request approved, days held",
  CONFIRMED: "Payment received, days booked",
  ACTIVE: "Item handed over",
  RETURN_PENDING: "Item returned",
  COMPLETED: "Rental complete",
  DECLINED: "Request declined",
  EXPIRED: "Request ended, out of time",
  WITHDRAWN: "Request withdrawn",
  CANCELLED: "Rental cancelled",
  OVERDUE: "Not returned by the return day",
  DISPUTED: "Sent to an admin",
};

// A log line inside one state: the note says what happened.
const WITHIN: Record<string, string> = {
  CONFIRMED: "Days moved",
  RETURN_PENDING: "Answer about the item",
  DISPUTED: "Answer about the item",
};

/** Notes the server writes on every move of a kind. The title already says it. */
const STOCK = new Set([
  "Rental requested",
  "Request sent",
  "Approved: dates held for payment",
  "Payment successful – rental confirmed",
  "Completed: rent and deposit settled",
  "Overdue: not returned by the end date",
  "Expired: not paid within the hold",
]);

function titleOf({ oldStatus, newStatus }: StatusLog) {
  if (oldStatus === newStatus) return WITHIN[newStatus] ?? "Update";
  if (oldStatus === "DISPUTED") return "Admin decision";
  return TITLES[newStatus] ?? newStatus;
}

/** Notes written before the redesign say "lender"; people see "owner" everywhere. */
function noteOf({ note }: StatusLog) {
  if (!note || STOCK.has(note) || /^Status changed from \w+ to \w+$/.test(note)) return null;
  return note
    .replace(/^(Renter|Owner) confirmed the condition: OK/, "The item is fine")
    .replace(/^(Renter|Owner) confirmed the condition: problem/i, "There is a problem")
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, (day) => formatDate(day))
    .replace(/\bthe lender\b/g, "the owner");
}

const SHOWN = 3;

/** What happened, newest first, with who did it. The latest few, and the rest on request. */
export function History({ rental, viewer }: { rental: Rental; viewer: Viewer }) {
  const logs = [...(rental.statusLogs ?? [])].reverse();
  const [all, setAll] = useState(false);
  const names = rentalNames(rental, viewer);
  const who = (id?: string | null) =>
    !id
      ? null
      : id === rental.renterId
        ? names.renterInline
        : id === rental.ownerId
          ? names.ownerInline
          : "an admin";

  return (
    <section aria-labelledby="history">
      <h2 id="history">History</h2>
      {logs.length === 0 ? (
        <p className="mt-3 text-body-sm text-on-surface-variant">Nothing has happened yet.</p>
      ) : (
        <ol className="mt-3 border-y border-outline">
          {(all ? logs : logs.slice(0, SHOWN)).map((log) => {
            const by = who(log.actorId);
            const note = noteOf(log);
            return (
              <li
                key={log.id}
                className="grid gap-x-6 gap-y-0.5 border-t border-outline py-3 text-body-sm first:border-t-0 sm:grid-cols-[11rem_minmax(0,1fr)]"
              >
                <time dateTime={log.createdAt} className="text-on-surface-variant tabular">
                  {formatDateTime(log.createdAt)}
                </time>
                <div>
                  <p className="text-body-sm">
                    <span className="font-medium">{titleOf(log)}</span>
                    {by && <span className="text-on-surface-variant"> by {by}</span>}
                  </p>
                  {note && (
                    <p className="mt-0.5 max-w-[64ch] text-body-sm text-pretty text-on-surface-variant">
                      {note}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {logs.length > SHOWN && !all && (
        <Button variant="outline" className="mt-4" onClick={() => setAll(true)}>
          Show all {logs.length}
        </Button>
      )}
    </section>
  );
}
