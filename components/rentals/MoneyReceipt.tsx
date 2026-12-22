import type { Rental } from "@/lib/hooks/useRentals";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { receiptOf } from "./receipt";
import type { Turn } from "./turn";

/** What it costs, what was paid and what goes back, on one slip. */
export function MoneyReceipt({
  rental,
  turn,
}: {
  rental: Rental;
  turn: Pick<Turn, "viewer" | "stage">;
}) {
  return (
    <section aria-labelledby="money">
      <h2 id="money">Money</h2>
      <div className="mt-3 border-y border-input">
        {receiptOf(rental, turn).map(({ title, lines, note }, i) => (
          <div key={title} className={cn("py-3", i > 0 && "border-t border-dashed border-input")}>
            <h3 className="mb-1 text-label-sm text-on-surface-variant">{title}</h3>
            <dl className="font-mono text-body-sm tabular">
              {lines.map((line) => (
                <div
                  key={line.label}
                  className={cn(
                    "flex items-baseline justify-between gap-4 py-1.5",
                    line.total && "font-semibold",
                  )}
                >
                  <dt className="min-w-0">
                    {line.label}
                    {line.detail && (
                      <span className="block text-label-sm font-normal text-on-surface-variant">
                        {line.detail}
                      </span>
                    )}
                  </dt>
                  {line.amount !== undefined && (
                    <dd className="shrink-0 text-right">{formatMoney(line.amount)}</dd>
                  )}
                </div>
              ))}
            </dl>
            {note && <p className="py-1 text-body-sm text-on-surface-variant">{note}</p>}
          </div>
        ))}
      </div>
    </section>
  );
}
