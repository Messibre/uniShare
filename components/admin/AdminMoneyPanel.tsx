"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { useAdminReadOnly } from "@/lib/hooks/useAdmin";
import {
  useAdminMoney,
  useBuildPayoutBatch,
  useMarkSent,
  type AdminPayout,
  type AdminRefund,
} from "@/lib/hooks/useMoney";
import { PAYOUT_METHOD_LABELS } from "@/lib/settlement/account";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { RefundReason } from "@/lib/generated/prisma";

const REASONS: Record<RefundReason, string> = {
  CANCELLED: "Cancelled before handover: rent and deposit",
  LATE_PAYMENT: "Paid after the hold ended",
  AMOUNT_MISMATCH: "Paid a different amount: check Chapa first",
  DEPOSIT: "Deposit back after the return",
};

const cardClass =
  "space-y-3 rounded-xl border border-outline-variant bg-surface p-5 shadow-[var(--shadow-level-1)]";

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

/** "Mark sent" needs the reference of the transfer the admin made. */
function MarkSent({ kind, id, readOnly }: { kind: "refunds" | "payouts"; id: string; readOnly: boolean }) {
  const [reference, setReference] = useState("");
  const mark = useMarkSent(kind);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await mark.mutateAsync({ id, reference });
      toast.success(kind === "refunds" ? "Refund marked sent" : "Payout marked sent");
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : "Could not mark it sent");
    }
  };
  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2 border-t border-outline/60 pt-3">
      <div className="min-w-48 flex-1 space-y-1">
        <Label htmlFor={`ref-${id}`}>Transfer reference</Label>
        <Input
          id={`ref-${id}`}
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          disabled={readOnly}
          required
        />
      </div>
      <Button type="submit" disabled={readOnly || mark.isPending || !reference.trim()}>
        {mark.isPending ? "Saving..." : "Mark sent"}
      </Button>
    </form>
  );
}

function Sent({ reference, sentAt }: { reference: string | null; sentAt: string | null }) {
  return (
    <p className="border-t border-outline/60 pt-3 text-body-sm text-on-surface">
      Sent {sentAt && formatDateTime(sentAt)} · reference {reference}
    </p>
  );
}

function RefundCard({ refund, readOnly }: { refund: AdminRefund; readOnly: boolean }) {
  const { borrower } = refund;
  return (
    <li className={cardClass}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-body-lg font-semibold text-on-surface">
          {formatMoney(refund.amount)} to {borrower.fullName}
        </h3>
        <Badge variant="outline">{REASONS[refund.reason]}</Badge>
      </div>
      <div className="grid gap-1 text-body-sm text-on-surface-variant sm:grid-cols-2">
        <p>
          {borrower.email}
          {borrower.phone && ` · ${borrower.phone}`}
        </p>
        <p>
          <Link href={`/rentals/${refund.rental.id}`} className="hover:text-primary hover:underline">
            {refund.rental.itemName}
          </Link>{" "}
          · payment {refund.txRef}
        </p>
        <p>Owed since {formatDate(refund.createdAt)}</p>
        {refund.reason === "CANCELLED" && (
          <p>Lender cancelled {plural(refund.lenderCancellations, "paid booking", "paid bookings")}</p>
        )}
        {refund.chapaReported && <p>Chapa reported {refund.chapaReported}</p>}
      </div>
      {refund.status === "OWED" ? (
        <MarkSent kind="refunds" id={refund.id} readOnly={readOnly} />
      ) : (
        <Sent reference={refund.reference} sentAt={refund.sentAt} />
      )}
    </li>
  );
}

function PayoutCard({ payout, readOnly }: { payout: AdminPayout; readOnly: boolean }) {
  const { lender, account } = payout;
  return (
    <li className={cardClass}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-body-lg font-semibold text-on-surface">
          {formatMoney(payout.amount)} to {lender.fullName}
        </h3>
        <Badge variant="outline">Week of {formatDate(payout.periodStart)}</Badge>
      </div>
      <div className="grid gap-1 text-body-sm text-on-surface-variant sm:grid-cols-2">
        <p>
          {lender.email}
          {lender.phone && ` · ${lender.phone}`}
        </p>
        <p>
          {plural(payout.rentals, "rental", "rentals")} · cancelled{" "}
          {plural(lender.cancellations, "paid booking", "paid bookings")}
        </p>
        {account ? (
          <p className="font-medium text-on-surface">
            {PAYOUT_METHOD_LABELS[account.method]}
            {account.bankName && ` (${account.bankName})`}: {account.accountNumber} ·{" "}
            {account.accountName}
          </p>
        ) : (
          <p className="text-error">No payout account</p>
        )}
      </div>
      {payout.status === "OWED" ? (
        <MarkSent kind="payouts" id={payout.id} readOnly={readOnly} />
      ) : (
        <Sent reference={payout.reference} sentAt={payout.sentAt} />
      )}
    </li>
  );
}

function Section({ title, empty, children }: { title: string; empty: string; children: React.ReactNode[] }) {
  return (
    <section className="space-y-3">
      <h2 className="text-h3 font-semibold text-on-surface">{title}</h2>
      {children.length === 0 ? (
        <p className="rounded-xl border border-dashed border-outline-variant bg-surface-container-low px-4 py-6 text-center text-body-md text-on-surface-variant">
          {empty}
        </p>
      ) : (
        <ul className="space-y-4">{children}</ul>
      )}
    </section>
  );
}

/** Refunds and lender payouts to send by hand, and the weekly batch (F5, F6). */
export function AdminMoneyPanel() {
  const [status, setStatus] = useState<"OWED" | "SENT">("OWED");
  const { data, isLoading } = useAdminMoney(status);
  const readOnly = useAdminReadOnly();
  const build = useBuildPayoutBatch();
  const ready = data?.unbatched.filter((l) => l.hasAccount).length ?? 0;

  const buildBatch = async () => {
    try {
      const result = await build.mutateAsync();
      toast.success(`${plural(result.created, "payout", "payouts")} added to this week's batch`);
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : "Could not build the batch");
    }
  };

  return (
    <div className="space-y-6">
      <Tabs value={status} onValueChange={(v) => setStatus(v as "OWED" | "SENT")}>
        <TabsList className="bg-surface-container-low">
          <TabsTrigger value="OWED">To send</TabsTrigger>
          <TabsTrigger value="SENT">Sent</TabsTrigger>
        </TabsList>
      </Tabs>

      {isLoading || !data ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : (
        <>
          <Section
            title="Refunds"
            empty={status === "OWED" ? "No refunds to send." : "No refunds sent yet."}
          >
            {data.refunds.map((r) => (
              <RefundCard key={r.id} refund={r} readOnly={readOnly} />
            ))}
          </Section>

          <Section
            title="Payouts"
            empty={status === "OWED" ? "No payouts to send. Build this week's batch below." : "No payouts sent yet."}
          >
            {data.payouts.map((p) => (
              <PayoutCard key={p.id} payout={p} readOnly={readOnly} />
            ))}
          </Section>

          {status === "OWED" && (
            <section className={cardClass}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="text-h3 font-semibold text-on-surface">Not in a batch yet</h2>
                  <p className="text-body-sm text-on-surface-variant">
                    Lender earnings and deposit shares from completed rentals. Lenders without a
                    payout account wait until they add one.
                  </p>
                </div>
                <Button onClick={buildBatch} disabled={readOnly || build.isPending || ready === 0}>
                  {build.isPending ? "Building..." : "Build this week's batch"}
                </Button>
              </div>
              {data.unbatched.length === 0 ? (
                <p className="text-body-md text-on-surface-variant">Every lender's money is in a batch.</p>
              ) : (
                <ul className="space-y-1 text-body-sm text-on-surface">
                  {data.unbatched.map((l) => (
                    <li key={l.lenderId} className="flex flex-wrap items-center gap-2">
                      <span className="tabular-nums">{formatMoney(l.amount)}</span>
                      <span>
                        {l.fullName} · {plural(l.rentals, "rental", "rentals")} · cancelled{" "}
                        {plural(l.cancellations, "paid booking", "paid bookings")}
                      </span>
                      {!l.hasAccount && (
                        <Badge variant="outline" className="border-error/40 text-error">
                          Blocked: no payout account
                        </Badge>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
