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
