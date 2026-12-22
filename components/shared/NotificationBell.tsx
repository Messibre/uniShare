"use client";

import Link from "next/link";
import { Bell } from "lucide-react";
import type { NotificationType } from "@/lib/generated/prisma";
import {
  useMarkNotificationsRead,
  useNotifications,
  type Notification,
} from "@/lib/hooks/useNotifications";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatDateTime } from "@/lib/utils/format";

const MESSAGES: Record<NotificationType, (item: string) => string> = {
  REQUEST_RECEIVED: (item) => `New request for ${item}`,
  REQUEST_APPROVED: (item) => `Your request for ${item} was approved. Pay before the hold ends.`,
  REQUEST_DECLINED: (item) => `Your request for ${item} was declined`,
  REQUEST_EXPIRED: (item) => `Your request for ${item} expired`,
  HOLD_EXPIRING: (item) => `Your hold on ${item} ends within 2 hours. Pay to keep the dates.`,
  BOOKING_CONFIRMED: (item) => `Booking confirmed for ${item}`,
  HANDED_OVER: (item) => `${item} was handed over`,
  RETURN_STARTED: (item) => `${item} was returned`,
  DISPUTE_OPENED: (item) => `A dispute was opened on ${item}`,
  RENTAL_COMPLETED: (item) => `Rental of ${item} is complete`,
  RENTAL_CANCELLED: (item) => `Booking for ${item} was cancelled`,
};

function message(n: Notification) {
  return MESSAGES[n.type](n.itemName ?? "an item");
}

export function NotificationBell() {
  const { data } = useNotifications();
  const { mutate: markRead } = useMarkNotificationsRead();
  const notifications = data?.notifications ?? [];
  const unread = data?.unread ?? 0;

  // Only the notifications on screen are marked, so one that arrives while
  // the list is open stays unread.
  const handleOpenChange = (open: boolean) => {
    const ids = notifications.filter((n) => !n.readAt).map((n) => n.id);
    if (open && ids.length > 0) markRead(ids);
  };

  return (
    <DropdownMenu onOpenChange={handleOpenChange}>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
            className="relative h-9 w-9 rounded-full p-0 text-on-surface-variant"
          >
            <Bell className="h-5 w-5" />
            {unread > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-error px-1 text-[10px] font-semibold text-on-error">
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-80 max-h-96 overflow-y-auto">
        {notifications.length === 0 ? (
          <p className="px-2 py-6 text-center text-sm text-on-surface-variant">
            No notifications yet
          </p>
        ) : (
          notifications.map((n) => (
            <DropdownMenuItem
              key={n.id}
              render={
                <Link
                  href={n.rentalId ? `/rentals/${n.rentalId}` : "/dashboard"}
                  className="flex w-full flex-col items-start gap-0.5 cursor-pointer"
                >
                  <span className={n.readAt ? "text-on-surface-variant" : "font-medium text-on-surface"}>
                    {message(n)}
                  </span>
                  <span className="text-xs text-on-surface-variant">
                    {formatDateTime(n.createdAt)}
                  </span>
                </Link>
              }
            />
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
