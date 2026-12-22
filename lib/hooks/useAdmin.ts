import {
  keepPreviousData,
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
  /** How they were verified, in the words the profile page uses. */
  verification?: {
    label: string;
    method: "NONE" | "FAYDA" | "ADMIN_MANUAL";
    revoked: boolean;
  };
  /** items: listings on the site now, paused ones included. */
  _count?: { items: number; rentalsAsRenter: number; rentalsAsOwner?: number };
}

export interface AdminRental {
  id: string;
  status: string;
  totalPrice: number;
  startDate: string;
  endDate: string;
  createdAt?: string;
  holdExpiresAt?: string | null;
  returnedAt?: string | null;
  payment?: "SUCCESS" | "NEEDS_REFUND" | "PENDING" | "FAILED" | null;
  refundOwed?: boolean;
  refundSent?: boolean;
  item: { id: string; name: string; ownerType?: "PLATFORM" | "USER" };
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
  isDemo?: boolean;
  imageUrl?: string | null;
  campusId?: string | null;
  /** Booked or held rentals that a removal would not stop. */
  openRentals?: number;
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
    // A new search or filter keeps the old rows until the new ones are here.
    placeholderData: keepPreviousData,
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
  /** Who or what was changed, by name. Null when it no longer exists. */
  target?: { label: string; detail?: string; href?: string } | null;
}

/** The groups in the admin queue, each a number in AdminAttention. */
export type QueueGroup =
  | "platformRequests"
  | "overdueRentals"
  | "openDisputes"
  | "refundsOwed"
  | "payoutsOwed";

export interface AdminAttention {
  pendingRentals: number;
  unverifiedUsers: number;
  /** Refunds and lender payouts waiting to be sent by hand (F5). */
  refundsOwed: number;
  payoutsOwed: number;
  failedPayments24h: number;
  openDisputes: number;
  /** Marked OVERDUE, or active past the end day (C2). */
  overdueRentals: number;
  /** Requests for the platform's own items: only admins can approve (B4). */
  platformRequests: number;
  /** Requests that wait for another owner. */
  ownerRequests: number;
  /** The one that has waited longest in each group, and when it is due. */
  oldest: Record<QueueGroup, { at: string; label: string } | null>;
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
    staleTime: 30 * 1000,
    // Three or four admins share this queue, so it keeps itself up to date.
    refetchInterval: 2 * 60 * 1000,
    refetchOnWindowFocus: true,
  });
}

export function useAdminAudit() {
  return useAdminList<AdminAuditEntry, "entries">(
    adminKeys.audit(),
    "/admin/audit",
    "entries",
    {},
  );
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

function useReadOnlyFlag() {
  return useQuery({
    ...adminOverviewQuery,
    select: (response: AdminStats) => Boolean(response.readOnly),
  });
}

/** True when the signed-in admin is the read-only demo login. */
export function useAdminDemo() {
  return useReadOnlyFlag().data ?? false;
}

/**
 * Whether to lock every change. Also true for the moment before we know, so a
 * button never looks usable and then turns off. The server refuses the demo
 * login's changes either way.
 */
export function useAdminReadOnly() {
  const { data, isPending } = useReadOnlyFlag();
  return data ?? isPending;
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
  filters: ListFilters & {
    status?: string;
    ownerType?: "PLATFORM" | "USER";
    userId?: string;
  } = {},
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
