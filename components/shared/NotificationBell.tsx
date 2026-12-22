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
  HANDED_OVER: (item) => `${item} was handed over. Tell us within 24 hours if that is wrong.`,
  RETURN_STARTED: (item) => `${item} was returned. Confirm its condition within 24 hours.`,
  DISPUTE_OPENED: (item) => `An admin is reviewing your rental of ${item}`,
  RENTAL_COMPLETED: (item) => `Rental of ${item} is complete`,
  RENTAL_CANCELLED: (item) => `Booking for ${item} was cancelled`,
};

function message(n: Notification) {
  return MESSAGES[n.type](n.itemName ?? "an item");
}

export function NotificationBell() {
  const { data, isError } = useNotifications();
  const { mutate: markRead } = useMarkNotificationsRead();
  const notifications = data?.notifications ?? [];
  const unread = data?.unread ?? 0;

  // Only the notifications on screen are marked, so one that arrives while
  // the list is open stays unread. Unread ones older than this list can't be
  // opened from here, so then all are marked, or the badge would never clear.
  const handleOpenChange = (open: boolean) => {
    if (!open || unread === 0) return;
    const ids = notifications.filter((n) => !n.readAt).map((n) => n.id);
    markRead(data?.nextCursor && unread > ids.length ? "all" : ids);
  };

  return (
    <DropdownMenu onOpenChange={handleOpenChange}>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
            size="icon"
            className="relative"
          >
            <Bell className="size-4.5" aria-hidden="true" />
            {unread > 0 && (
              <span className="absolute -right-0.5 top-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-primary-container px-1 text-[11px] font-semibold text-on-primary-container">
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="max-h-96 w-88 max-w-[calc(100vw-2rem)] overflow-y-auto">
        {notifications.length === 0 ? (
          <DropdownMenuItem disabled className="py-3 data-disabled:opacity-100 text-on-surface-variant">
            {isError
              ? "Notifications didn't load. We'll try again in a minute."
              : data
                ? "No notifications yet"
                : "Loading…"}
          </DropdownMenuItem>
        ) : (
          notifications.map((n) => (
            <DropdownMenuItem
              key={n.id}
              render={
                <Link
                  href={n.rentalId ? `/rentals/${n.rentalId}` : "/dashboard"}
                  className="flex w-full cursor-pointer flex-col items-start gap-0.5 hover:no-underline"
                >
                  <span className={n.readAt ? "text-on-surface-variant" : "font-medium text-on-surface"}>
                    {message(n)}
                  </span>
                  <span className="text-label-sm font-normal text-on-surface-variant">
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
