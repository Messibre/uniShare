import { formatMoney } from "@/lib/money";
import type { Item } from "@/lib/hooks/useItems";

export function Price({
  item,
  own,
}: {
  item: Pick<Item, "pricePerDay" | "deposit">;
  /** The owner reads it, so the deposit isn't theirs to get back. */
  own?: boolean;
}) {
  return (
    <div>
      <p className="text-body-md">
        <span className="text-h1 tabular">{formatMoney(item.pricePerDay)}</span> a day
      </p>
      <p className="mt-1 text-body-sm text-pretty text-on-surface-variant">
        {item.deposit
          ? `Plus a ${formatMoney(item.deposit)} deposit. ${own ? "The renter gets" : "You get"} it back when you both confirm the item is fine.`
          : "No deposit."}
      </p>
    </div>
  );
}

/**
 * The main action. On phones it stays at the bottom of the screen while the
 * listing scrolls, then rests in its own place, so it never covers the end of
 * the page.
 */
export function ActionBar({
  amount,
  note,
  notice,
  children,
}: {
  amount: string;
  note: string;
  notice?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-3 max-lg:sticky max-lg:bottom-0 max-lg:z-20 max-lg:-mx-4 max-lg:border-t max-lg:border-outline max-lg:bg-surface max-lg:px-4 max-lg:pt-3 max-lg:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {notice}
      <div className="flex items-center justify-between gap-4 lg:*:[a,button]:w-full">
        <p className="min-w-0 leading-tight lg:hidden">
          <span className="block text-h3 tabular">{amount}</span>
          <span className="block text-label-sm font-normal text-on-surface-variant">{note}</span>
        </p>
        {children}
      </div>
    </div>
  );
}
