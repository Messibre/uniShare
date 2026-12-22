import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import type { RentalStatus, UserAction } from "@/lib/rentals/transitions";

export interface Rental {
  id: string;
  itemId: string;
  renterId: string;
  ownerId: string;
  startDate: string;
  endDate: string;
  returnedAt?: string | null;
  totalPrice: number;
  status: RentalStatus;
  /** End of the payment hold, set when the owner approves. */
  holdExpiresAt?: string | null;
  /** When the owner confirmed the handover; the renter may object for 24 h. */
  handoverAt?: string | null;
  /** The one no-show reschedule was used. */
  rescheduledAt?: string | null;
  renterCondition?: Verdict;
  renterConditionNote?: string | null;
  renterConditionPhotoUrl?: string | null;
  ownerCondition?: Verdict;
  ownerConditionNote?: string | null;
  ownerConditionPhotoUrl?: string | null;
  /** The decided deposit outcome; completion settles it. */
  depositOutcome?: "FULL_REFUND" | "PARTIAL_REFUND" | "NO_REFUND" | null;
  depositToLender?: number | null;
  disputes?: Dispute[];
  /** Money owed or sent back to the renter. */
  refunds?: Refund[];
  createdAt: string;
  updatedAt: string;
  item?: Item;
  renter?: User;
  owner?: User;
  statusLogs?: StatusLog[];
  payments?: Payment[];
}

type Verdict = "OK" | "PROBLEM" | null;

interface User {
  id: string;
  fullName: string;
  email: string;
  /** Null until the booking is paid (H3). */
  phone?: string | null;
}

export interface Dispute {
  id: string;
  kind: "HANDOVER" | "NO_SHOW" | "RETURN_CONDITION" | "MISSING_ITEM";
  status: "OPEN" | "RESOLVED";
  notes: string;
  resolution: string | null;
  depositToLender: number | null;
  reason: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface Refund {
  id?: string;
  amount: number;
  reason: "CANCELLED" | "LATE_PAYMENT" | "AMOUNT_MISMATCH" | "DEPOSIT";
  /** OWED until an admin sent it by hand. */
  status: "OWED" | "SENT";
  sentAt?: string | null;
}

/** What a side reports about a paid rental (POST /rentals/[id]/reports). */
export type RentalReport =
  | { type: "HANDOVER_OBJECTION"; note: string }
  | { type: "NO_SHOW"; newStartDate?: string; note?: string }
  | { type: "CONDITION"; verdict: "OK" | "PROBLEM"; note?: string; photoUrl?: string }
  | { type: "MISSING_ITEM"; note: string };

interface Item {
  id: string;
  name: string;
  category: string;
  pricePerDay: number;
  deposit?: number | null;
  imageUrl?: string;
  ownerType?: "PLATFORM" | "USER";
  campusId?: string | null;
  meetingPoint?: string | null;
}

export interface StatusLog {
  id: string;
  oldStatus: string | null;
  newStatus: string;
  note: string | null;
  /** Who made the change; null when the system did. */
  actorId?: string | null;
  createdAt: string;
}

export interface Payment {
  id: string;
  amount: number;
  /** The two parts of amount. Null on payments from before they were stored. */
  rentAmount?: number | null;
  depositAmount?: number | null;
  status: "PENDING" | "SUCCESS" | "FAILED" | "NEEDS_REFUND";
  type: string;
  txRef: string;
  createdAt: string;
  updatedAt: string;
  /** failure_status is Chapa's verdict on a FAILED payment. */
  metadata?: { failure_status?: string } | null;
}

interface PaginatedRentalsResponse {
  rentals: Rental[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

interface CreateRentalData {
  itemId: string;
  startDate: string;
  endDate: string;
}

interface UpdateStatusData {
  status: UserAction;
  note?: string;
}

export const rentalKeys = {
  all: ["rentals"] as const,
  lists: () => [...rentalKeys.all, "list"] as const,
  list: (filters: Record<string, any>) =>
    [...rentalKeys.lists(), filters] as const,
  details: () => [...rentalKeys.all, "detail"] as const,
  detail: (id: string) => [...rentalKeys.details(), id] as const,
};

export function useRentals(filters?: {
  /** One side only: rentals the user booked, or rentals of their items. */
  as?: "renter" | "owner";
  status?: Rental["status"];
  startDate?: string;
  endDate?: string;
  category?: string;
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
}) {
  return useQuery({
    queryKey: rentalKeys.list(filters || {}),
    queryFn: async () => {
      const normalizedFilters = filters ?? {};

      const response = await apiClient<PaginatedRentalsResponse>("/rentals", {
        params: normalizedFilters,
      });

      return response;
    },
    staleTime: 30 * 1000,
  });
}

export function useRental(
  id: string,
  options?: { refetchInterval?: (rental: Rental | undefined) => number | false },
) {
  return useQuery({
    queryKey: rentalKeys.detail(id),
    queryFn: async () => {
      const response = await apiClient<{ rental: Rental }>(`/rentals/${id}`);
      return response.rental;
    },
    enabled: !!id,
    staleTime: 30 * 1000,
    refetchInterval: options?.refetchInterval
      ? (query) => options.refetchInterval!(query.state.data)
      : undefined,
  });
}

export function useCreateRental() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: CreateRentalData) => {
      const response = await apiClient<{ rental: Rental }>("/rentals", {
        method: "POST",
        body: data,
      });
      return response.rental;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: rentalKeys.lists() });
    },
  });
}

export function refreshRental(queryClient: QueryClient, id: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: rentalKeys.detail(id) }),
    queryClient.invalidateQueries({ queryKey: rentalKeys.lists() }),
    // A rental that completes changes what its owner is owed.
    queryClient.invalidateQueries({ queryKey: ["payouts"] }),
  ]);
}

export function useUpdateRentalStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      id,
      data,
    }: {
      id: string;
      data: UpdateStatusData;
    }) => {
      const response = await apiClient<{ rental: Rental }>(
        `/rentals/${id}/status`,
        {
          method: "PATCH",
          body: data,
        },
      );
      return response.rental;
    },
    // Resolves once the page shows the new state, so no button of the old
    // state can be pressed twice.
    onSuccess: (_, { id }) => refreshRental(queryClient, id),
  });
}

export function useRentalReport() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, report }: { id: string; report: RentalReport }) => {
      const response = await apiClient<{ rental: Rental }>(`/rentals/${id}/reports`, {
        method: "POST",
        body: report,
      });
      return response.rental;
    },
    // Resolves once the page shows the new state, so no button of the old
    // state can be pressed twice.
    onSuccess: (_, { id }) => refreshRental(queryClient, id),
  });
}
