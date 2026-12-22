import { Skeleton } from "@/components/ui/skeleton";

function Header() {
  return (
    <div className="mb-8">
      <Skeleton className="h-8 w-64 max-w-full" />
      <Skeleton className="mt-2 h-5 w-96 max-w-full" />
    </div>
  );
}

function Loading({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="status">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

export function RowsSkeleton({ rows = 6, className = "h-17" }: { rows?: number; className?: string }) {
  return (
    <div className="divide-y divide-outline border-y border-outline">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={`flex items-center justify-between gap-6 ${className}`}>
          <div className="w-full max-w-xs space-y-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3.5 w-full" />
          </div>
          <Skeleton className="h-9 w-24 shrink-0" />
        </div>
      ))}
    </div>
  );
}

export function DisputesSkeleton() {
  return (
    <Loading label="Loading disputes">
      <div className="border-y border-outline py-5">
        <Skeleton className="h-6 w-72 max-w-full" />
        <Skeleton className="mt-2 h-5 w-56 max-w-full" />
        <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <Skeleton className="h-80" />
          <Skeleton className="h-80" />
        </div>
      </div>
    </Loading>
  );
}

export function MoneySkeleton() {
  return (
    <Loading label="Loading money to send">
      <Skeleton className="mb-3 h-6 w-28" />
      <RowsSkeleton rows={2} className="h-36" />
      <Skeleton className="mt-10 mb-3 h-6 w-28" />
      <RowsSkeleton rows={1} className="h-36" />
    </Loading>
  );
}

export function QueueSkeleton() {
  return (
    <Loading label="Checking what needs an admin">
      <RowsSkeleton rows={3} className="h-19" />
    </Loading>
  );
}

/** The whole page, while the session is checked or the page loads. */
export function AdminPageSkeleton({ page }: { page: "overview" | "disputes" | "money" }) {
  return (
    <>
      <Header />
      {page === "overview" ? (
        <>
          <QueueSkeleton />
          <Skeleton className="mt-10 mb-6 h-11 w-80 max-w-full" />
          <RowsSkeleton />
        </>
      ) : (
        <>
          <Skeleton className="mb-6 h-11 w-48" />
          {page === "disputes" ? <DisputesSkeleton /> : <MoneySkeleton />}
        </>
      )}
    </>
  );
}
