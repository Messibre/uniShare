import { Skeleton } from "@/components/ui/skeleton";

export function NeedsSkeleton() {
  return (
    <div className="mt-3 divide-y divide-outline border-y border-outline">
      {[0, 1].map((i) => (
        <div key={i} className="flex flex-wrap items-center gap-x-8 gap-y-3 py-4">
          <Skeleton className="h-9 w-44" />
          <div className="flex min-w-56 flex-1 items-center gap-3">
            <Skeleton className="size-14 shrink-0" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-5 w-full max-w-60" />
              <Skeleton className="h-4 w-full max-w-72" />
            </div>
          </div>
          <Skeleton className="h-11 w-full sm:w-36" />
        </div>
      ))}
    </div>
  );
}

export function BoardSkeleton() {
  return (
    <div className="mt-3 border-b border-outline pt-7">
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className="border-t border-outline py-3 md:flex md:h-21 md:items-center md:py-0"
        >
          <div className="flex items-center gap-3 md:w-72 md:shrink-0">
            <Skeleton className="size-13 shrink-0" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3.5 w-32" />
            </div>
          </div>
          <div className="mt-3 flex-1 md:mt-0">
            <Skeleton className="h-8 w-1/3" style={{ marginLeft: `${15 + i * 14}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function RowsSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="divide-y divide-outline border-y border-outline">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 py-3">
          <Skeleton className="size-13 shrink-0" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-full max-w-52" />
            <Skeleton className="h-3.5 w-32" />
          </div>
        </div>
      ))}
    </div>
  );
}
