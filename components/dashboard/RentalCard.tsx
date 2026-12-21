"use client";

import Link from "next/link";
import { Package } from "lucide-react";
import { toast } from "sonner";
import { usePayNow } from "@/lib/hooks/usePayments";
import { useUpdateRentalStatus } from "@/lib/hooks/useRentals";
import {
  CheckoutFallbackLink,
  PayFailureNotice,
} from "@/components/rentals/PayNotices";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDateRange, formatDateTime } from "@/lib/utils/format";
import { formatMoney } from "@/lib/money";
import { getRentalStatusColor } from "@/lib/utils/status";
import { isPastDeadline, respondBy, type RentalStatus } from "@/lib/rentals/transitions";
import { SafeImage } from "@/components/shared/SafeImage";

interface RentalCardItem {
  name?: string;
  imageUrl?: string;
}

interface RentalCardProps {
  id: string;
  status: RentalStatus;
  startDate: string;
  endDate: string;
  totalPrice: number;
  createdAt: string;
  holdExpiresAt?: string | null;
  item?: RentalCardItem;
  /** The viewer's side: the renter pays, the owner answers requests. */
  side: "renter" | "owner";
}

export function RentalCard({
  id,
  status,
  startDate,
  endDate,
  totalPrice,
  createdAt,
  holdExpiresAt,
  item,
  side,
}: RentalCardProps) {
  const { payNow, isPaying, checkoutUrl, failure } = usePayNow();
  const updateStatus = useUpdateRentalStatus();
  const open = !isPastDeadline({ status, createdAt, holdExpiresAt });
  const showPay = side === "renter" && status === "AWAITING_PAYMENT" && open;
  const showAnswer = side === "owner" && status === "REQUESTED" && open;

  const answer = async (to: "AWAITING_PAYMENT" | "DECLINED") => {
    try {
      await updateStatus.mutateAsync({ id, data: { status: to } });
      toast.success(to === "DECLINED" ? "Request declined" : "Approved. The dates are held for 10 hours.");
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : "Something went wrong. Try again.");
    }
  };

  let hint: string | null = null;
  if (status === "REQUESTED" && open) {
    hint =
      side === "renter"
        ? "Waiting for the owner to answer"
        : `Answer by ${formatDateTime(respondBy(createdAt))}`;
  } else if (status === "AWAITING_PAYMENT" && open && holdExpiresAt) {
    hint = `${side === "renter" ? "Pay" : "Held for payment"} until ${formatDateTime(holdExpiresAt)}`;
  }

  return (
    <article className="group flex flex-col overflow-hidden rounded-xl border border-outline bg-surface shadow-[var(--shadow-level-1)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-level-2)]">
      <div className="flex gap-4 p-4">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-surface-container">
          {item?.imageUrl ? (
            <SafeImage
              src={item.imageUrl || "/placeholder.svg"}
              alt=""
              className="h-full w-full object-cover"
            />
          ) : (
            <Package
              className="h-6 w-6 text-on-surface-variant"
              aria-hidden="true"
            />
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-start justify-between gap-2">
            <h3 className="truncate text-body-md font-semibold text-on-surface">
              {item?.name || "Unknown item"}
            </h3>
            <Badge
              className={`shrink-0 border text-label-sm font-medium ${getRentalStatusColor(status)}`}
            >
              {status}
            </Badge>
          </div>
          <p className="mt-0.5 text-label-sm text-on-surface-variant">
            {formatDateRange(startDate, endDate)}
          </p>
          {hint && <p className="mt-0.5 text-label-sm text-warning">{hint}</p>}
        </div>
      </div>
      <div className="mt-auto flex items-center justify-between border-t border-outline/60 px-4 py-3">
        <span className="text-body-lg font-semibold text-primary">
          {formatMoney(totalPrice)}
        </span>
        <div className="flex items-center gap-2">
          {showPay && (
            <Button
              size="sm"
              onClick={() => payNow(id)}
              disabled={isPaying}
              className="bg-primary-container text-on-primary-container hover:bg-primary-container/90"
            >
              {isPaying ? "Opening Chapa…" : "Pay now"}
            </Button>
          )}
          {showAnswer && (
            <>
              <Button
                size="sm"
                onClick={() => answer("AWAITING_PAYMENT")}
                disabled={updateStatus.isPending}
                className="bg-primary-container text-on-primary-container hover:bg-primary-container/90"
              >
                Approve
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => answer("DECLINED")}
                disabled={updateStatus.isPending}
                className="border-outline-variant text-on-surface hover:bg-surface-container"
              >
                Decline
              </Button>
            </>
          )}
          <Button
            size="sm"
            variant="outline"
            render={<Link href={`/rentals/${id}`}>View</Link>}
            className="border-outline-variant text-on-surface hover:bg-surface-container"
          />
        </div>
      </div>
      {showPay && (failure || checkoutUrl) && (
        <div className="border-t border-outline/60 px-4 py-2">
          {failure ? (
            <PayFailureNotice failure={failure} />
          ) : (
            <CheckoutFallbackLink href={checkoutUrl!} />
          )}
        </div>
      )}
    </article>
  );
}
