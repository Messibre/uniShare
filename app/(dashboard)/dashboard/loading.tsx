import { NeedsSkeleton } from "@/components/dashboard/DashboardSkeleton";
import { PageHeader } from "@/components/shared/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";

export default function DashboardLoading() {
  return (
    <div role="status" aria-label="Loading your dashboard">
      <PageHeader
        title="Dashboard"
        actions={
          <>
            <Skeleton className="h-11 w-30" />
            <Skeleton className="h-11 w-28" />
          </>
        }
      />
      <div className="min-h-svh">
        <section>
          <h2>Needs you now</h2>
          <NeedsSkeleton />
        </section>
      </div>
    </div>
  );
}
