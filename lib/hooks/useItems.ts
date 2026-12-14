import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";

interface Item {
  id: string;
  name: string;
  description?: string;
  category: string;
  pricePerDay: number;
  deposit?: number;
  imageUrl?: string;
  isSynthetic?: boolean;
  isDemo?: boolean;
  status: "AVAILABLE" | "RENTED" | "MAINTENANCE" | "REMOVED";
  ownerType: "PLATFORM" | "EndUser";
  ownerId: string | null;
  owner?: {
    id: string;
    fullName: string;
    email: string;
  };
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

type ItemFilters = {
  search?: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  available?: boolean;
  mine?: boolean;
  limit?: number;
};

interface CreateItemData {
  name: string;
  description?: string;
  category: string;
  pricePerDay: number;
  deposit?: number;
  imageUrl?: string;
}

interface UpdateItemData extends Partial<CreateItemData> {
  status?: Item["status"];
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
  options?: { initialPage?: ItemsPage },
) {
  return useInfiniteQuery({
    queryKey: [...itemKeys.lists(), "browse", filters],
    queryFn: async ({ pageParam }) => {
      const response = await apiClient<ItemsPage>("/items", {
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

export function useItem(id: string) {
  return useQuery({
    queryKey: itemKeys.detail(id),
    queryFn: async () => {
      const response = await apiClient<{ item: Item }>(`/items/${id}`);
      return response.item;
    },
    enabled: !!id,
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

export function useDeleteItem() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      await apiClient(`/items/${id}`, { method: "DELETE" });
    },
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: itemKeys.detail(id) });
      queryClient.invalidateQueries({ queryKey: itemKeys.lists() });
    },
  });
}
