import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { adminKeys } from "@/lib/hooks/useAdmin";
import type { RentalStatus } from "@/lib/rentals/transitions";
import type { DisputeKind, DisputeResolution } from "@/lib/generated/prisma";

type Party = { id: string; fullName: string; email: string; phone: string | null };
type Verdict = "OK" | "PROBLEM" | null;

export interface AdminDispute {
  id: string;
  kind: DisputeKind;
  status: "OPEN" | "RESOLVED";
  openedById: string | null;
  notes: string;
  resolution: DisputeResolution | null;
  depositToLender: number | null;
  reason: string | null;
  resolvedAt: string | null;
  /** The admin who decided, by name. */
  resolvedBy?: string | null;
  createdAt: string;
  rental: {
    id: string;
    status: RentalStatus;
    renterId: string;
    ownerId: string;
    startDate: string;
    endDate: string;
    handoverAt: string | null;
    returnedAt: string | null;
    renterCondition: Verdict;
    renterConditionNote: string | null;
    renterConditionPhotoUrl: string | null;
    ownerCondition: Verdict;
    ownerConditionNote: string | null;
    ownerConditionPhotoUrl: string | null;
    item: { id: string; name: string; ownerType: "PLATFORM" | "USER" };
    renter: Party;
    owner: Party;
    /** What the renter paid as deposit, in ETB. */
    deposit: number;
    /** Rent and deposit together, as paid. Null when nothing was paid. */
    paid?: number | null;
  };
}

export interface ResolveDisputeData {
  resolution: DisputeResolution;
  depositToLender?: string;
  reason: string;
}

const disputeKeys = {
  list: (status: "OPEN" | "RESOLVED") => [...adminKeys.all, "disputes", status] as const,
};

export function useAdminDisputes(status: "OPEN" | "RESOLVED") {
  return useQuery({
    queryKey: disputeKeys.list(status),
    queryFn: async () =>
      (await apiClient<{ disputes: AdminDispute[] }>("/admin/disputes", { params: { status } }))
        .disputes,
    staleTime: 30 * 1000,
    // Another admin may have decided one since.
    refetchOnWindowFocus: true,
  });
}

export function useResolveDispute() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: ResolveDisputeData }) =>
      apiClient<{ message: string }>(`/admin/disputes/${id}`, { method: "PATCH", body: data }),
    onSuccess: () => {
      // The lists, the attention queue and the audit log all change.
      queryClient.invalidateQueries({ queryKey: adminKeys.all });
    },
  });
}
