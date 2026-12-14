import { Users, Boxes, Receipt, Clock, Building2 } from "lucide-react";
import type { ReactNode } from "react";
import { StatCard } from "@/components/dashboard/StatCard";
import { Skeleton } from "@/components/ui/skeleton";

interface AdminStats {
  totalUsers: number;
  totalRentals: number;
  totalItems: number;
  curatedItems: number;
  pendingRentals: number;
  platformItems: number;
}

interface AdminStatsGridProps {
  stats?: AdminStats;
  isLoading: boolean;
  onOpen?: (tab: string, filter?: string) => void;
}

const formatCount = (n = 0) => n.toLocaleString("en-US");

/** A card that opens the list behind its number. */
function CardButton({
  onClick,
  children,
}: {
  onClick?: () => void;
  children: ReactNode;
}) {
  if (!onClick) return <>{children}</>;
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-xl text-left transition-shadow hover:shadow-[var(--shadow-level-1)] focus-visible:outline-2 focus-visible:outline-primary"
    >
      {children}
    </button>
  );
}

export function AdminStatsGrid({
  stats,
  isLoading,
  onOpen,
}: AdminStatsGridProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-24 w-full rounded-xl" />
        ))}
      </div>
    );
  }

  const pending = stats?.pendingRentals ?? 0;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <CardButton onClick={onOpen && (() => onOpen("users"))}>
        <StatCard
          label="Active users"
          value={formatCount(stats?.totalUsers)}
          hint="Accounts not deleted"
          icon={Users}
        />
      </CardButton>
      <StatCard
        label="All items"
        value={formatCount(stats?.totalItems)}
        hint={`${formatCount(stats?.curatedItems)} curated, rest generated`}
        icon={Boxes}
      />
      <CardButton onClick={onOpen && (() => onOpen("rentals"))}>
        <StatCard
          label="All rentals"
          value={formatCount(stats?.totalRentals)}
          hint="Every booking, any status"
          icon={Receipt}
        />
      </CardButton>
      <CardButton onClick={onOpen && (() => onOpen("rentals", "PENDING"))}>
        <StatCard
          label="Pending rentals"
          value={formatCount(pending)}
          hint={pending ? "Waiting for owner to confirm" : "None waiting"}
          icon={Clock}
          accent={pending > 0}
        />
      </CardButton>
      <CardButton onClick={onOpen && (() => onOpen("platform"))}>
        <StatCard
          label="Platform items"
          value={formatCount(stats?.platformItems)}
          hint="Owned by UniShare"
          icon={Building2}
        />
      </CardButton>
    </div>
  );
}
