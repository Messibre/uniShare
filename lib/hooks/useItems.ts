import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { ApiError, apiClient } from "@/lib/api-client";
import { useAuthStore } from "@/lib/stores/auth-store";
import type { UnavailableRange } from "@/lib/utils/calendar";

export type ListingStatus = "PUBLISHED" | "PAUSED" | "WITHDRAWN" | "REMOVED";

export interface Item {
  id: string;
  name: string;
  description?: string | null;
  category: string;
  pricePerDay: number;
  deposit?: number | null;
  imageUrl?: string | null;
  isSynthetic?: boolean;
  isDemo?: boolean;
  campusId: string | null;
  // Present only for signed-in viewers.
  meetingPoint?: string | null;
  listingStatus: ListingStatus;
  ownerType: "PLATFORM" | "USER";
  ownerId: string | null;
  owner?: {
    id: string;
    fullName: string;
  };
  /** Days a request would be refused for. Only on a single item. */
  unavailable?: UnavailableRange[];
  createdAt: string;
  updatedAt: string;
}

export interface ItemsPage {
  items: Item[];
  // Counted only for the first page; later pages return null.
  total: number | null;
  // True when there are more than `total` matches (the count stops at 1,000).
  totalCapped: boolean;
  curated?: number | null;
  nextCursor: string | null;
}

/** What Browse shows of an item. The server's first page has these fields as well. */
export type CatalogItem = Pick<
  Item,
  "id" | "name" | "category" | "pricePerDay" | "campusId" | "imageUrl" | "isSynthetic" | "isDemo"
>;
export type CatalogPage = Omit<ItemsPage, "items"> & { items: CatalogItem[] };

type ItemFilters = {
  search?: string;
  category?: string;
  campus?: string;
  minPrice?: number;
  maxPrice?: number;
  available?: boolean;
  mine?: boolean;
  limit?: number;
};

export interface CreateItemData {
  name: string;
  description?: string;
  category: string;
  pricePerDay: number;
  deposit?: number;
  imageUrl?: string;
  campusId?: string;
  meetingPoint?: string;
}

interface UpdateItemData extends Partial<Omit<CreateItemData, "imageUrl">> {
  /** null takes the photo off. */
  imageUrl?: string | null;
  listingStatus?: Exclude<ListingStatus, "REMOVED">;
}

export const itemKeys = {
  all: ["items"] as const,
  lists: () => [...itemKeys.all, "list"] as const,
  list: (filters: Record<string, any>) =>
    [...itemKeys.lists(), filters] as const,
  details: () => [...itemKeys.all, "detail"] as const,
  detail: (id: string) => [...itemKeys.details(), id] as const,
};

export function useItems(filters?: ItemFilters) {
  return useQuery({
    queryKey: itemKeys.list(filters || {}),
    queryFn: async () => {
      const response = await apiClient<ItemsPage>("/items", {
        params: filters ?? {},
      });
      return response;
    },
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
  });
}

/**
 * The public catalog, one cursor page at a time. `initialPage` is the
 * server-rendered first page for the same filters.
 */
export function useBrowseItems(
  filters: ItemFilters,
  options?: { initialPage?: CatalogPage },
) {
  return useInfiniteQuery({
    queryKey: [...itemKeys.lists(), "browse", filters],
    queryFn: async ({ pageParam }) => {
      const response = await apiClient<CatalogPage>("/items", {
        params: pageParam ? { ...filters, cursor: pageParam } : filters,
      });
      return response;
    },
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    initialData: options?.initialPage
      ? { pages: [options.initialPage], pageParams: [null] }
      : undefined,
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
  });
}

/** A refusal will not change on a second try; a dropped connection may. */
function retryOnce(failures: number, error: Error) {
  const worthIt = error instanceof ApiError ? error.status >= 500 : error instanceof TypeError;
  return failures < 1 && worthIt;
}

/**
 * One item as the current viewer may see it: the meeting point, and a
 * withdrawn listing, depend on who asks. So each viewer has their own cache
 * entry, and someone who was signed in waits for the session check first.
 */
export function useItem(id: string) {
  const viewer = useAuthStore((state) => state.user?.id);
  const checking = useAuthStore((state) => state.isLoading);
  return useQuery({
    queryKey: viewer ? [...itemKeys.detail(id), viewer] : itemKeys.detail(id),
    queryFn: async () => {
      const response = await apiClient<{ item: Item }>(`/items/${id}`);
      return response.item;
    },
    enabled: !!id && !(viewer && checking),
    retry: retryOnce,
    staleTime: 60 * 1000,
  });
}

export function useCreateItem() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: CreateItemData) => {
      const response = await apiClient<{ item: Item }>("/items", {
        method: "POST",
        body: data,
      });
      return response.item;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: itemKeys.lists() });
    },
  });
}

export function useUpdateItem() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: UpdateItemData }) => {
      const response = await apiClient<{ item: Item }>(`/items/${id}`, {
        method: "PATCH",
        body: data,
      });
      return response.item;
    },
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: itemKeys.detail(id) });
      queryClient.invalidateQueries({ queryKey: itemKeys.lists() });
    },
  });
}
