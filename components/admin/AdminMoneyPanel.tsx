"use client";

import { useId, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { useAdminDemo, useAdminReadOnly } from "@/lib/hooks/useAdmin";
import {
  useAdminMoney,
  useBuildPayoutBatch,
  useMarkSent,
  type AdminPayout,
  type AdminRefund,
  type MoneyToSend,
} from "@/lib/hooks/useMoney";
import { CopyButton } from "@/components/shared/CopyButton";
import { FormField } from "@/components/shared/FormField";
import { EmptyState, ErrorState, Notice } from "@/components/shared/States";
import { StatusLabel } from "@/components/shared/StatusLabel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { addMoney, formatMoney } from "@/lib/money";
import { PAYOUT_METHOD_LABELS } from "@/lib/settlement/account";
import { addDays, dayKey } from "@/lib/utils/calendar";
import { formatDateRange, formatDateTime } from "@/lib/utils/format";
import type { RefundReason } from "@/lib/generated/prisma";
import { ConfirmDialog, Receipt } from "./ConfirmDialog";
import { useAdminParams } from "./params";
import { MoneySkeleton } from "./skeletons";
import { count, elapsed } from "./words";

const SHOWN = 100;

const REASONS: Record<RefundReason, string> = {
  CANCELLED: "The rental was cancelled before the handover. This is the rent and the deposit.",
  LATE_PAYMENT: "The payment came after the hold ended.",
  AMOUNT_MISMATCH: "The payment was for a different amount.",
  DEPOSIT: "The item came back. This is the deposit.",
};

const linked =
  "font-medium text-on-surface underline decoration-outline underline-offset-4 hover:decoration-current";

type Sending = {
  kind: "refunds" | "payouts";
  id: string;
  amount: number;
  name: string;
  /** Where it goes, in one line. */
  to: string;
  reference: string;
};

const total = (rows: { amount: number }[]) => formatMoney(addMoney(0, ...rows.map((r) => r.amount)));
const week = (monday: string) => formatDateRange(monday, addDays(dayKey(monday), 6));

/** A value to type into another app: easy to read, one tap to copy. */
function Copyable({
  label,
  value,
  copy,
  name,
  mono,
}: {
  label: string;
  value: React.ReactNode;
  /** What is copied. Left out when there is nothing real to copy. */
  copy?: string;
  /** For screen readers: "account number of Dawit". */
  name: string;
  mono?: boolean;
}) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-3 sm:justify-start">
      <dt className="shrink-0 text-on-surface-variant sm:w-32">{label}</dt>
      <dd className="flex min-w-0 items-center gap-1 text-right text-on-surface sm:text-left">
        <span className={mono ? "font-mono break-all" : "break-words"}>{value}</span>
        {copy && <CopyButton value={copy} label={name} />}
      </dd>
    </div>
  );
}

function Transfer({
  amount,
  name,
  children,
  aside,
}: {
  amount: number;
  name: string;
  children: React.ReactNode;
  aside: React.ReactNode;
}) {
  return (
    <li className="grid gap-5 py-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-12">
      <div className="min-w-0 space-y-3">
        <div className="flex items-center gap-1">
          <h3 className="min-w-0 break-words text-on-surface">
            <span className="tabular">{formatMoney(amount)}</span> to {name}
          </h3>
          <CopyButton value={amount.toFixed(2)} label={`amount for ${name}`} />
        </div>
        {children}
      </div>
      <div>{aside}</div>
    </li>
  );
}

/** The reference of the transfer the admin just made, then a last check. */
function MarkSent({
  name,
  amount,
  readOnly,
  onSend,
}: {
  name: string;
  amount: number;
  readOnly: boolean;
  onSend: (reference: string) => void;
}) {
  const [reference, setReference] = useState("");
  const [error, setError] = useState<string>();
  const id = useId();
  return (
    <form
      noValidate
      className="space-y-3"
      aria-label={`Mark ${formatMoney(amount)} to ${name} sent`}
      onSubmit={(event) => {
        event.preventDefault();
        if (reference.trim()) return onSend(reference.trim());
        setError("Enter the reference of the transfer.");
        document.getElementById(id)?.focus();
      }}
    >
      <FormField id={id} label="Transfer reference" error={error} hint="From telebirr or the bank, after you send it.">
        {(control) => (
          <Input
            {...control}
            value={reference}
            maxLength={100}
            autoComplete="off"
            disabled={readOnly}
            onChange={(e) => {
              setReference(e.target.value);
              setError(undefined);
            }}
          />
        )}
      </FormField>
      <Button type="submit" variant="ink" disabled={readOnly} className="max-sm:w-full">
        Mark sent
      </Button>
    </form>
  );
}

function Sent({ row, name }: { row: AdminRefund | AdminPayout; name: string }) {
  return (
    <div className="space-y-1 text-body-sm">
      <StatusLabel label="Sent" tone="good" />
      <p className="text-on-surface-variant">
        {row.sentAt && formatDateTime(row.sentAt)}
        {row.sentBy && `, by ${row.sentBy}`}
      </p>
      {row.reference && (
        <p className="flex items-center gap-1 text-on-surface-variant">
          <span className="min-w-0 break-all">
            Reference <span className="font-mono text-on-surface">{row.reference}</span>
          </span>
          <CopyButton value={row.reference} label={`reference of the transfer to ${name}`} />
        </p>
      )}
    </div>
  );
}

type RowProps = { readOnly: boolean; onSend: (sending: Sending) => void };

function RefundRow({ refund, readOnly, onSend }: RowProps & { refund: AdminRefund }) {
  const { borrower, amount } = refund;
  const name = borrower.fullName;
  return (
    <Transfer
      amount={amount}
      name={name}
      aside={
        refund.status === "SENT" ? (
          <Sent row={refund} name={name} />
        ) : (
          <MarkSent
            name={name}
            amount={amount}
            readOnly={readOnly}
            onSend={(reference) =>
              onSend({
                kind: "refunds",
                id: refund.id,
                amount,
                name,
                to: borrower.phone ?? borrower.email,
                reference,
              })
            }
          />
        )
      }
    >
      <p className="max-w-[65ch] text-body-sm text-on-surface-variant">
        <Link href={`/rentals/${refund.rental.id}`} className={linked}>
          {refund.rental.itemName}
        </Link>
        . {REASONS[refund.reason]}
      </p>
      {refund.reason === "AMOUNT_MISMATCH" && (
        <Notice tone="warning" title="Check Chapa before you send this">
          {/* The server writes "?" when it never learned the amount. */}
          {refund.chapaReported && !refund.chapaReported.startsWith("?")
            ? `Chapa reported ${refund.chapaReported}.`
            : "We don't know the amount Chapa took."}{" "}
          The refund here is {formatMoney(amount)}.
        </Notice>
      )}
      <dl className="text-body-sm">
        <Copyable
          label="Phone"
          value={borrower.phone ?? "None. Write to them first."}
          copy={borrower.phone ?? undefined}
          name={`phone number of ${name}`}
        />
        <Copyable label="Email" value={borrower.email} copy={borrower.email} name={`email of ${name}`} />
        <Copyable
          label="Chapa payment"
          value={refund.txRef}
          copy={refund.txRef}
          name={`payment reference of ${name}`}
          mono
        />
      </dl>
      <p className="text-body-sm text-on-surface-variant">
        {refund.status === "OWED" && `Owed for ${elapsed(refund.createdAt)}. `}
        {refund.reason === "CANCELLED" &&
          refund.lenderCancellations > 0 &&
          `This owner has cancelled ${count(refund.lenderCancellations, "paid booking")}.`}
      </p>
    </Transfer>
  );
}

function PayoutRow({ payout, readOnly, onSend }: RowProps & { payout: AdminPayout }) {
  const demo = useAdminDemo();
  const { lender, account, amount } = payout;
  const name = lender.fullName;
  const method =
    account && `${account.bankName ?? PAYOUT_METHOD_LABELS[account.method]}`;
  return (
    <Transfer
      amount={amount}
      name={name}
      aside={
        payout.status === "SENT" ? (
          <Sent row={payout} name={name} />
        ) : (
          <>
            {!account && (
              <Notice tone="warning" title="No payout account" className="mb-4">
                Ask {name} to add one in Settings. If you sent the money another way, mark it here.
              </Notice>
            )}
            <MarkSent
              name={name}
              amount={amount}
              readOnly={readOnly}
              onSend={(reference) =>
                onSend({
                  kind: "payouts",
                  id: payout.id,
                  amount,
                  name,
                  to: account ? `${method} ${account.accountNumber}` : (lender.phone ?? lender.email),
                  reference,
                })
              }
            />
          </>
        )
      }
    >
      <dl className="text-body-sm">
        {account && (
          <>
            <Copyable label="Send with" value={method} name="" />
            <Copyable
              label="Account number"
              value={account.accountNumber}
              copy={demo ? undefined : account.accountNumber}
              name={`account number of ${name}`}
              mono
            />
            <Copyable
              label="Account name"
              value={account.accountName}
              copy={account.accountName}
              name={`account name of ${name}`}
            />
          </>
        )}
        {lender.phone && (
          <Copyable label="Phone" value={lender.phone} copy={lender.phone} name={`phone number of ${name}`} />
        )}
        <Copyable label="Email" value={lender.email} copy={lender.email} name={`email of ${name}`} />
      </dl>
      <p className="text-body-sm text-on-surface-variant">
        From {count(payout.rentals, "rental")}, in the batch of {week(payout.periodStart)}.
        {lender.cancellations > 0 && ` They have cancelled ${count(lender.cancellations, "paid booking")}.`}
      </p>
    </Transfer>
  );
}

function Section({
  title,
  rows,
  what,
  children,
}: {
  title: string;
  rows: { amount: number }[];
  /** "to renters" */
  what: string;
  children: React.ReactNode;
}) {
  if (rows.length === 0) return null;
  return (
    <section>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 border-b border-on-surface pb-2">
        <h2 className="text-on-surface">{title}</h2>
        <p className="text-body-sm text-on-surface-variant">
          <span className="font-semibold tabular text-on-surface">{total(rows)}</span> {what}
        </p>
      </div>
      <ul className="divide-y divide-outline border-b border-outline">{children}</ul>
      {rows.length === SHOWN && (
        <p className="mt-3 text-body-sm text-on-surface-variant">
          Only {SHOWN} are shown, so there may be more.
        </p>
      )}
    </section>
  );
}

/** Owners' money that is earned but in no payout yet, and the way to put it in one (F6). */
function Batch({ data, readOnly }: { data: MoneyToSend; readOnly: boolean }) {
  const build = useBuildPayoutBatch();
  const [asking, setAsking] = useState<MoneyToSend["unbatched"] | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const ready = data.unbatched.filter((l) => l.hasAccount);
  const thisWeek = data.batchWeek ? ` for ${week(data.batchWeek)}` : "";
  return (
    <section>
      <div className="border-b border-on-surface pb-2">
        <h2 ref={heading} tabIndex={-1} className="text-on-surface outline-none">
          Not in a payout yet
        </h2>
      </div>
      <p className="mt-3 max-w-[65ch] text-body-sm text-on-surface-variant">
        Once a week, put what owners have earned into one payout each. Then you send the payouts.
      </p>
      {data.unbatched.length === 0 ? (
        <p className="mt-3 text-body-sm text-on-surface">Nothing is left out. All earned money is in a payout.</p>
      ) : (
        <>
          <ul className="mt-3 divide-y divide-outline border-y border-outline">
            {data.unbatched.map((l) => (
              <li
                key={l.lenderId}
                className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3 text-body-sm"
              >
                <span className="min-w-0 break-words">
                  <span className="font-medium text-on-surface">{l.fullName}</span>{" "}
                  <span className="text-on-surface-variant">
                    from {count(l.rentals, "rental")}
                    {l.cancellations > 0 && `, cancelled ${count(l.cancellations, "paid booking")}`}
                  </span>
                </span>
                <span className="flex flex-wrap items-baseline gap-x-4">
                  {!l.hasAccount && <StatusLabel label="Waits for a payout account" tone="waiting" />}
                  <span className="font-medium tabular text-on-surface">{formatMoney(l.amount)}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button
              variant="outline"
              disabled={readOnly || ready.length === 0}
              onClick={() => setAsking(ready)}
            >
              Build this week&apos;s batch
            </Button>
            {ready.length === 0 && (
              <p className="text-body-sm text-on-surface-variant">
                No owner here has a payout account. They add one in Settings.
              </p>
            )}
          </div>
        </>
      )}
      <ConfirmDialog subject={asking} onClose={() => setAsking(null)} focusAfter={() => heading.current}>
        {(owners) => ({
          title: `Make ${count(owners.length, "payout")}${thisWeek}?`,
          description: "This sends no money. It adds the payouts to the list above, for you to send.",
          children: (
            <div className="max-h-64 overflow-y-auto">
              <Receipt
                lines={[
                  ...owners.map((l) => ({ label: l.fullName, value: formatMoney(l.amount) })),
                  { label: "Total", value: total(owners), strong: true },
                ]}
              />
            </div>
          ),
          confirm: "Build the batch",
          saving: "Building…",
          onConfirm: async () => {
            const { created } = await build.mutateAsync();
            toast.success(`${count(created, "payout")} added to the list`);
          },
        })}
      </ConfirmDialog>
    </section>
  );
}

function Money({
  status,
  onSend,
}: {
  status: "OWED" | "SENT";
  onSend: (sending: Sending) => void;
}) {
  const { data, isPending, isError, isFetching, refetch } = useAdminMoney(status);
  const readOnly = useAdminReadOnly();
  const owed = status === "OWED";
  if (isPending) return <MoneySkeleton />;
  if (!data) {
    return (
      <ErrorState
        title={owed ? "The money to send didn't load" : "The sent money didn't load"}
        description={owed ? "Someone may be waiting for money. Try again." : undefined}
        onRetry={() => refetch()}
        retrying={isFetching}
      />
    );
  }
  const none = data.refunds.length === 0 && data.payouts.length === 0;
  return (
    <div className="space-y-12">
      {isError && (
        <Notice tone="warning">
          The last refresh failed. Check with the other admins before you send anything.
        </Notice>
      )}
      {none &&
        (owed ? (
          <EmptyState
            title="No money to send"
            description="Refunds show up here on their own. Payouts show up when you build the weekly batch."
          />
        ) : (
          <EmptyState title="Nothing sent yet" description="Transfers you mark sent are kept here." />
        ))}
      <Section title="Refunds" rows={data.refunds} what="to renters">
        {data.refunds.map((refund) => (
          <RefundRow key={refund.id} refund={refund} readOnly={readOnly} onSend={onSend} />
        ))}
      </Section>
      <Section title="Payouts" rows={data.payouts} what="to owners">
        {data.payouts.map((payout) => (
          <PayoutRow key={payout.id} payout={payout} readOnly={readOnly} onSend={onSend} />
        ))}
      </Section>
      {owed && <Batch data={data} readOnly={readOnly} />}
    </div>
  );
}

/** Refunds and owner payouts to send by hand, and the weekly batch (F5, F6). */
export function AdminMoneyPanel() {
  const { get, set } = useAdminParams();
  const tab = get("show") === "sent" ? "sent" : "owed";
  const [sending, setSending] = useState<Sending | null>(null);
  const refund = useMarkSent("refunds");
  const payout = useMarkSent("payouts");
  const panel = useRef<HTMLDivElement>(null);
  return (
    <>
      <Tabs
        className="flex-col"
        value={tab}
        onValueChange={(next) => set({ show: next === "sent" ? "sent" : null }, "push")}
      >
        <TabsList>
          <TabsTrigger value="owed">To send</TabsTrigger>
          <TabsTrigger value="sent">Sent</TabsTrigger>
        </TabsList>
        <TabsContent ref={panel} value={tab} className="focus-visible:outline-2 focus-visible:outline-offset-4">
          <Money key={tab} status={tab === "sent" ? "SENT" : "OWED"} onSend={setSending} />
        </TabsContent>
      </Tabs>
      <ConfirmDialog subject={sending} onClose={() => setSending(null)} focusAfter={() => panel.current}>
        {({ kind, id, amount, name, to, reference }) => ({
          title: `Did you send ${formatMoney(amount)} to ${name}?`,
          description:
            kind === "refunds"
              ? `This goes in the ledger and can't be undone. ${name} gets an email that the refund is sent.`
              : "This goes in the ledger and can't be undone.",
          children: (
            <Receipt
              lines={[
                { label: "Amount", value: formatMoney(amount), strong: true },
                { label: "To", value: name },
                { label: kind === "refunds" ? "Contact" : "Account", value: to },
                { label: "Reference", value: reference },
              ]}
            />
          ),
          confirm: "Yes, mark sent",
          saving: "Saving…",
          onConfirm: async () => {
            await (kind === "refunds" ? refund : payout).mutateAsync({ id, reference });
            toast.success(`${formatMoney(amount)} to ${name} is marked sent`);
          },
        })}
      </ConfirmDialog>
    </>
  );
}
