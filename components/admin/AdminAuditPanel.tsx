"use client";

import Link from "next/link";
import { useAdminAudit, type AdminAuditEntry } from "@/lib/hooks/useAdmin";
import { formatMoney } from "@/lib/money";
import { todayKey } from "@/lib/utils/calendar";
import { formatDate, formatDateRange, formatDateTime } from "@/lib/utils/format";
import type { DisputeResolution } from "@/lib/generated/prisma";
import { AdminList } from "./AdminListControls";
import { count } from "./words";

type Details = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value : undefined);
const money = (value: unknown) => (typeof value === "number" ? formatMoney(value) : "an amount");

const DECIDED: Record<DisputeResolution, string> = {
  FULL_REFUND: "The whole deposit goes to the renter",
  PARTIAL_REFUND: "The deposit is split",
  NO_REFUND: "The whole deposit goes to the owner",
  HANDED_OVER: "The handover happened, the rental goes on",
  CANCELLED: "The rental is cancelled with a full refund",
};

function dates(d: Details) {
  const [start, end] = [text(d.startDate), text(d.endDate)];
  return start && end ? formatDateRange(start, end) : "dates";
}

function Target({ entry }: { entry: AdminAuditEntry }) {
  const { target, targetType, after } = entry;
  const saved = text((after as Details | null)?.name);
  const label = target?.label ?? saved ?? `${targetType.toLowerCase()} ${entry.targetId}`;
  if (!target?.href) return <span className="font-medium text-on-surface">{label}</span>;
  return (
    <Link
      href={target.href}
      className="font-medium text-on-surface underline decoration-outline underline-offset-4 hover:decoration-current"
    >
      {label}
    </Link>
  );
}

/** What was done, as the rest of a sentence that starts with the admin's name. */
const SENTENCES: Record<string, (target: React.ReactNode, a: Details, b: Details) => React.ReactNode> = {
  USER_VERIFY: (who) => <>verified {who}</>,
  USER_UNVERIFY: (who) => <>removed the verification of {who}</>,
  USER_DELETE: () => <>deleted a user&apos;s account</>,
  ITEM_CREATE: (item) => <>listed {item}</>,
  ITEM_REMOVE: (item) => <>removed {item}</>,
  ITEM_BLOCK_DATES: (item, a) => <>blocked {dates(a)} for {item}</>,
  ITEM_UNBLOCK_DATES: (item, _, b) => <>opened {dates(b)} again for {item}</>,
  RENTAL_DELETE: (item) => <>deleted a rental of {item}</>,
  DISPUTE_RESOLVE: (item) => <>decided the dispute about {item}</>,
  REFUND_SEND: (who, a) => <>marked {money(a.amount)} sent back to {who}</>,
  PAYOUT_BATCH: (who, a) => (
    <>
      put {money(a.amount)} for {who} in the weekly batch
      {typeof a.rentals === "number" && `, from ${count(a.rentals, "rental")}`}
    </>
  ),
  PAYOUT_SEND: (who, a) => <>marked {money(a.amount)} sent to {who}</>,
};

/** The why, and the reference, when the change has them. */
function Why({ entry }: { entry: AdminAuditEntry }) {
  const after = (entry.after ?? {}) as Details;
  const resolution = text(after.resolution) as DisputeResolution | undefined;
  const share = after.depositToLender;
  const reason = text(after.reason) ?? text(((entry.before ?? {}) as Details).reason);
  const reference = text(after.reference);
  return (
    <>
      {resolution && (
        <p className="text-body-sm text-on-surface">
          {DECIDED[resolution]}
          {resolution === "PARTIAL_REFUND" && typeof share === "number" && `, ${money(share)} to the owner`}.
        </p>
      )}
      {reason && (
        <p className="text-body-sm break-words text-on-surface-variant">Reason: {reason}</p>
      )}
      {reference && (
        <p className="text-body-sm break-all text-on-surface-variant">
          Reference <span className="font-mono">{reference}</span>
        </p>
      )}
    </>
  );
}

function Entry({ entry }: { entry: AdminAuditEntry }) {
  const sentence = SENTENCES[entry.action];
  const target = <Target entry={entry} />;
  const at = formatDateTime(entry.createdAt);
  return (
    <li className="flex gap-4 py-3 sm:gap-6">
      <time
        dateTime={entry.createdAt}
        title={at}
        className="w-11 shrink-0 text-body-sm tabular text-on-surface-variant"
      >
        {at.split(", ")[1]}
      </time>
      <div className="min-w-0 max-w-[70ch] space-y-0.5">
        <p className="text-body-sm break-words text-on-surface">
          {entry.admin.fullName}{" "}
          {sentence ? (
            sentence(target, (entry.after ?? {}) as Details, (entry.before ?? {}) as Details)
          ) : (
            <>
              {entry.action.toLowerCase().replace(/_/g, " ")}: {target}
            </>
          )}
        </p>
        <Why entry={entry} />
      </div>
    </li>
  );
}

/** Rows that share a day in Addis Ababa, in the order they came. */
function byDay(entries: AdminAuditEntry[]) {
  const days: { key: string; entries: AdminAuditEntry[] }[] = [];
  for (const entry of entries) {
    const key = todayKey(new Date(entry.createdAt));
    const last = days.at(-1);
    if (last?.key === key) last.entries.push(entry);
    else days.push({ key, entries: [entry] });
  }
  return days;
}

/** What the admins changed, newest first, with the reason they gave. */
export function AdminAuditPanel() {
  const query = useAdminAudit();
  const today = todayKey();
  return (
    <AdminList
      query={query}
      noun={["change", "changes"]}
      empty={{
        title: "No admin changes yet",
        description: "Every change an admin makes is written down here, with the reason.",
      }}
      filtered={false}
    >
      {(entries) => (
        <div className="space-y-6">
          {byDay(entries).map((day) => (
            <section key={day.key}>
              <h3 className="border-b border-outline pb-2 text-on-surface">
                {day.key === today ? "Today" : formatDate(day.key)}
              </h3>
              <ul className="divide-y divide-outline-variant">
                {day.entries.map((entry) => (
                  <Entry key={entry.id} entry={entry} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </AdminList>
  );
}
