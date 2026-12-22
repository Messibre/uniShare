import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import type { NotificationType } from "@/lib/generated/prisma";

export interface Notification {
  id: string;
  type: NotificationType;
  rentalId: string | null;
  itemName: string | null;
  readAt: string | null;
  createdAt: string;
}

interface NotificationsResponse {
  notifications: Notification[];
  nextCursor: string | null;
  unread: number;
}

export const notificationKeys = { all: ["notifications"] as const };

/** The newest page of the user's notifications, polled every minute. */
export function useNotifications({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: notificationKeys.all,
    queryFn: () => apiClient<NotificationsResponse>("/notifications"),
    enabled,
    refetchInterval: 60 * 1000,
  });
}

/**
 * Marks notifications read. The list keeps showing which ones were new until
 * the next fetch; only the unread count drops at once.
 */
export function useMarkNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[] | "all") =>
      apiClient<{ updated: number; unread: number }>("/notifications/read", {
        method: "POST",
        body: ids === "all" ? { all: true } : { ids },
      }),
    onSuccess: ({ unread }) => {
      queryClient.setQueryData<NotificationsResponse>(notificationKeys.all, (old) =>
        old ? { ...old, unread } : old,
      );
    },
  });
}
