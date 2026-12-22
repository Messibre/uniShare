import { Skeleton } from "@/components/ui/skeleton";

/** The rental page before its data: the same blocks at the same heights. */
export function RentalSkeleton() {
  return (
    <div role="status" aria-label="Loading rental">
      <h1 className="sr-only">Rental</h1>
      <Skeleton className="mb-4 h-5 w-24" />
      <div className="mb-8 flex items-center gap-3">
        <Skeleton className="size-14 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-7 w-full max-w-80" />
          <Skeleton className="h-4 w-full max-w-60" />
        </div>
      </div>
      <div className="rounded-xl border border-outline bg-surface-container-low p-4 sm:p-6">
        <Skeleton className="h-4 w-44" />
        <Skeleton className="mt-3 h-7 w-full max-w-88" />
        <Skeleton className="mt-3 h-4 w-full max-w-md" />
        <Skeleton className="mt-6 h-11 w-full sm:w-44" />
      </div>
      <Skeleton className="mt-8 h-25 w-full sm:h-29" />
      <div className="mt-12 grid grid-cols-1 gap-10 lg:grid-cols-2 lg:gap-16">
        {[0, 1].map((i) => (
          <div key={i}>
            <Skeleton className="h-6 w-28" />
            <div className="mt-3 divide-y divide-outline border-y border-outline">
              {[0, 1, 2].map((j) => (
                <div key={j} className="flex justify-between py-4">
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="h-4 w-20" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
