import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
  createdAt: string;
  updatedAt: string;
  item?: Item;
  renter?: User;
  owner?: User;
  statusLogs?: StatusLog[];
  payments?: Payment[];
}

interface User {
  id: string;
  fullName: string;
  email: string;
}

interface Item {
  id: string;
  name: string;
  category: string;
  pricePerDay: number;
  deposit?: number | null;
  imageUrl?: string;
  ownerType?: "PLATFORM" | "USER";
}

interface StatusLog {
  id: string;
  oldStatus: string | null;
  newStatus: string;
  note: string | null;
  createdAt: string;
}

export interface Payment {
  id: string;
  amount: number;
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
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: rentalKeys.detail(id) });
      queryClient.invalidateQueries({ queryKey: rentalKeys.lists() });
    },
  });
}
