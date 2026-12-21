import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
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

export interface AdminRental {
  id: string;
  status: string;
  totalPrice: number;
  startDate: string;
  endDate: string;
  item: { id: string; name: string };
  renter: { id: string; fullName: string; email: string };
  owner: { id: string; fullName: string; email: string };
}

export interface AdminPlatformItem {
  id: string;
  name: string;
  category: string;
  pricePerDay: number;
  deposit: number | null;
  listingStatus: string;
  isSynthetic: boolean;
  createdAt: string;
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

// Sort is "field:asc" or "field:desc"; the server ignores fields it does not offer.
type ListFilters = { search?: string; sort?: string; limit?: number };

/**
 * One server-paged admin list. Each page asks for the rows after the last
 * row it has (nextCursor); rows are flattened in page order.
 */
function useAdminList<Row, Key extends string>(
  queryKey: readonly unknown[],
  path: string,
  rowsKey: Key,
  filters: Record<string, string | number | boolean | undefined>,
) {
  return useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) =>
      apiClient<Record<Key, Row[]> & { nextCursor: string | null }>(path, {
        params: pageParam ? { ...filters, cursor: pageParam } : filters,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    select: (data) => data.pages.flatMap((page) => page[rowsKey]),
    staleTime: 60 * 1000,
  });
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

export interface AdminAttention {
  pendingRentals: number;
  unverifiedUsers: number;
  needsRefund: number;
  refunds: {
    id: string;
    txRef: string;
    amount: number;
    createdAt: string;
    EndUser: { fullName: string; email: string };
  }[];
  failedPayments24h: number;
  openDisputes: number;
  /** Marked OVERDUE, or active past the end day (C2). */
  overdueRentals: number;
}

export const adminKeys = {
  all: ["admin"] as const,
  stats: () => [...adminKeys.all, "stats"] as const,
  // Under stats, so every change that refreshes the stats refreshes it too.
  attention: () => [...adminKeys.stats(), "attention"] as const,
  users: () => [...adminKeys.all, "users"] as const,
  usersList: (filters?: Record<string, any>) =>
    [...adminKeys.users(), filters] as const,
  rentals: () => [...adminKeys.all, "rentals"] as const,
  rentalsList: (filters?: Record<string, any>) =>
    [...adminKeys.rentals(), filters] as const,
  platformItems: (filters?: Record<string, any>) =>
    [...adminKeys.all, "platformItems", filters] as const,
  audit: () => [...adminKeys.all, "audit"] as const,
};

export function useAdminAttention() {
  return useQuery({
    queryKey: adminKeys.attention(),
    queryFn: async () => {
      const response = await apiClient<{ attention: AdminAttention }>(
        "/admin/attention",
      );
      return response.attention;
    },
    staleTime: 60 * 1000,
  });
}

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

export function useAdminUsers(
  filters: ListFilters & {
    isVerified?: boolean;
    role?: "STUDENT" | "ADMIN";
  } = {},
) {
  return useAdminList<AdminUser, "users">(
    adminKeys.usersList(filters),
    "/admin/users",
    "users",
    filters,
  );
}

export function useVerifyUser() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      userId,
      verified,
      reason,
    }: {
      userId: string;
      verified: boolean;
      // Required by the server: the override is audited (FAY-13).
      reason: string;
    }) => {
      const response = await apiClient<{ user: AdminUser }>(
        `/admin/users/${userId}/verify`,
        {
          method: "PATCH",
          body: { verified, reason },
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

export function useAdminRentals(
  filters: ListFilters & { status?: string; userId?: string } = {},
) {
  return useAdminList<AdminRental, "rentals">(
    adminKeys.rentalsList(filters),
    "/admin/rentals",
    "rentals",
    filters,
  );
}

export function useAdminPlatformItems(filters: ListFilters = {}) {
  return useAdminList<AdminPlatformItem, "items">(
    adminKeys.platformItems(filters),
    "/admin/items",
    "items",
    filters,
  );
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
      campusId: string;
      meetingPoint: string;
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
      queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "platformItems"],
      });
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
      queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "platformItems"],
      });
    },
  });
}
