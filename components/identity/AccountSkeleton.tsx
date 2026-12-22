import { PageHeader } from "@/components/shared/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";

/** The profile or settings page before the account loads: `rows` fields per section. */
export function AccountSkeleton({ title, rows }: { title: string; rows: number[] }) {
  return (
    <div role="status" aria-label={`Loading ${title.toLowerCase()}`}>
      <PageHeader title={title} />
      {rows.map((fields, i) => (
        <div
          key={i}
          className="grid grid-cols-1 gap-x-16 gap-y-5 border-t border-outline py-8 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
        >
          <div className="space-y-2">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-4 w-full max-w-56" />
          </div>
          <div className="max-w-xl space-y-5">
            {Array.from({ length: fields }, (_, j) => (
              <div key={j} className="space-y-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-11 w-full" />
              </div>
            ))}
            <Skeleton className="h-11 w-32" />
          </div>
        </div>
      ))}
    </div>
  );
}
