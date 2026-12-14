import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";

export interface AdminUser {
  id: string;
  fullName: string;
  email: string;
  role: "STUDENT" | "ADMIN";
  isIdVerified: boolean;
  createdAt: string;
  _count?: { items: number; rentalsAsRenter: number };
}

interface Rental {
  id: string;
  status: string;
  totalPrice: number;
  startDate: string;
  endDate: string;
  item: { id: string; name: string; owner: { id: string; fullName: string } };
  renter: { id: string; fullName: string; email: string };
  owner: { id: string; fullName: string; email: string };
  payments: any[];
}

interface AdminStats {
  stats: {
    totalUsers: number;
    totalRentals: number;
    totalItems: number;
    curatedItems: number;
    pendingRentals: number;
    platformItems: number;
  };
  // True for the demo admin login: every change is refused by the API.
  readOnly?: boolean;
}

interface PaginatedUsersResponse {
  users: AdminUser[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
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

export interface AdminAuditEntry {
  id: string;
  action: string;
  targetType: string;
  targetId: string;
  before: unknown;
  after: unknown;
  createdAt: string;
  admin: { fullName: string; email: string };
}

export const adminKeys = {
  all: ["admin"] as const,
  stats: () => [...adminKeys.all, "stats"] as const,
  users: () => [...adminKeys.all, "users"] as const,
  usersList: (filters?: Record<string, any>) =>
    [...adminKeys.users(), filters] as const,
  rentals: () => [...adminKeys.all, "rentals"] as const,
  rentalsList: (filters?: Record<string, any>) =>
    [...adminKeys.rentals(), filters] as const,
  audit: () => [...adminKeys.all, "audit"] as const,
};

export function useAdminAudit() {
  return useQuery({
    queryKey: adminKeys.audit(),
    queryFn: async () => {
      const response = await apiClient<{ entries: AdminAuditEntry[] }>(
        "/admin/audit",
      );
      return response.entries;
    },
    staleTime: 30 * 1000,
  });
}

const adminOverviewQuery = {
  queryKey: adminKeys.stats(),
  queryFn: () => apiClient<AdminStats>("/admin"),
  staleTime: 5 * 60 * 1000,
};

export function useAdminStats() {
  return useQuery({
    ...adminOverviewQuery,
    select: (response: AdminStats) => response.stats,
  });
}

/** True when the signed-in admin is the read-only demo login. */
export function useAdminReadOnly() {
  const { data } = useQuery({
    ...adminOverviewQuery,
    select: (response: AdminStats) => Boolean(response.readOnly),
  });
  return data ?? false;
}

export function useAdminUsers(filters?: {
  search?: string;
  isVerified?: boolean;
  role?: "STUDENT" | "ADMIN";
  page?: number;
  limit?: number;
}) {
  return useQuery({
    queryKey: adminKeys.usersList(filters || {}),
    queryFn: async () => {
      const normalizedFilters = filters ?? {};

      const response = await apiClient<PaginatedUsersResponse>("/admin/users", {
        params: normalizedFilters,
      });

      return response;
    },
    staleTime: 60 * 1000,
  });
}

export function useVerifyUser() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      userId,
      verified,
    }: {
      userId: string;
      verified: boolean;
    }) => {
      const response = await apiClient<{ user: AdminUser }>(
        `/admin/users/${userId}/verify`,
        {
          method: "PATCH",
          body: { verified },
        },
      );
      return response.user;
    },
    onSuccess: () => {
      // Invalidate all user lists so the verification status updates instantly
      queryClient.invalidateQueries({ queryKey: adminKeys.users() });
      // Also invalidate stats because verification status affects totals
      queryClient.invalidateQueries({ queryKey: adminKeys.stats() });
      queryClient.invalidateQueries({ queryKey: adminKeys.audit() });
    },
  });
}

export function useAdminRentals(filters?: {
  status?: string;
  userId?: string;
  page?: number;
  limit?: number;
}) {
  return useQuery({
    queryKey: adminKeys.rentalsList(filters || {}),
    queryFn: async () => {
      const normalizedFilters = filters ?? {};

      const response = await apiClient<PaginatedRentalsResponse>(
        "/admin/rentals",
        {
          params: normalizedFilters,
        },
      );

      return response;
    },
    staleTime: 60 * 1000,
  });
}

export function useCreatePlatformItem() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: {
      name: string;
      description?: string;
      category: string;
      pricePerDay: number;
      deposit?: number;
      imageUrl?: string;
    }) => {
      const response = await apiClient<{ item: any }>("/admin/items", {
        method: "POST",
        body: data,
      });
      return response.item;
    },
    onSuccess: () => {
      // Invalidate admin stats (platformItems count)
      queryClient.invalidateQueries({ queryKey: adminKeys.stats() });
      queryClient.invalidateQueries({ queryKey: adminKeys.audit() });
      // Invalidate the regular items list so the new platform item appears
      queryClient.invalidateQueries({ queryKey: ["items", "list"] });
    },
  });
}
export function useAdminDeleteUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (userId: string) => {
      await apiClient(`/admin/users/${userId}`, { method: "DELETE" });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminKeys.users() });
      queryClient.invalidateQueries({ queryKey: adminKeys.stats() });
      queryClient.invalidateQueries({ queryKey: adminKeys.audit() });
    },
  });
}

export function useAdminDeleteItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (itemId: string) => {
      await apiClient(`/admin/items/${itemId}`, { method: "DELETE" });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminKeys.stats() });
      queryClient.invalidateQueries({ queryKey: adminKeys.audit() });
      // Invalidate both admin items and public items
      queryClient.invalidateQueries({ queryKey: ["items", "list"] });
    },
  });
}
