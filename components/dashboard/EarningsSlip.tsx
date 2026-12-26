import Link from "next/link";
import { Notice } from "@/components/shared/States";
import type { Earnings } from "@/lib/hooks/usePayouts";
import { formatMoney } from "@/lib/money";
import { ROUTES } from "@/lib/utils/constants";
import { formatDate } from "@/lib/utils/format";

const PAYOUTS = `${ROUTES.SETTINGS}#payouts`;

/** What the owner's rentals earned: still owed, already paid, and each payout. */
export function EarningsSlip({ earnings, hasAccount, payouts = [] }: Earnings) {
  const { owed, paid } = earnings;
  return (
    <>
      <div className="border-y border-input">
        <dl className="py-2">
          <Line term="Owed to you" amount={owed} strong />
          <Line term="Paid to you" amount={paid} />
        </dl>
        {payouts.length > 0 && (
          <div className="border-t border-dashed border-input py-3">
            <h3 className="text-label-sm text-on-surface-variant">Weekly payouts</h3>
            <dl>
              {payouts.map((p) => (
                <Line
                  key={p.id}
                  term={p.status === "SENT" && p.sentAt ? `Sent ${formatDate(p.sentAt)}` : "Next to be sent"}
                  detail={p.reference ? `Ref ${p.reference}` : undefined}
                  amount={p.amount}
                />
              ))}
            </dl>
          </div>
        )}
      </div>
      <p className="mt-3 text-body-sm text-pretty text-on-surface-variant">
        The rent, less UniShare&apos;s 10%, sent once a week.{" "}
        {!hasAccount && owed === 0 && (
          <Link href={PAYOUTS} className="underline underline-offset-3">
            Add a payout account
          </Link>
        )}
      </p>
      {!hasAccount && owed > 0 && (
        <Notice tone="warning" title="We can't pay you yet" className="mt-4 sm:flex-col sm:items-start">
          <Link href={PAYOUTS} className="underline underline-offset-3">
            Add a payout account
          </Link>
        </Notice>
      )}
    </>
  );
}

function Line({
  term,
  detail,
  amount,
  strong,
}: {
  term: string;
  detail?: string;
  amount: number;
  strong?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-body-sm">
      <dt className={strong ? "font-medium" : undefined}>
        {term}
        {detail && (
          <span className="block text-label-sm font-normal text-on-surface-variant">
            {detail}
          </span>
        )}
      </dt>
      <dd className={strong ? "text-h2 tabular" : "tabular"}>{formatMoney(amount)}</dd>
    </div>
  );
}
