const WAITING = "bg-yellow-500/15 text-yellow-600 border-yellow-500/20";
const CLOSED = "bg-gray-500/15 text-gray-600 border-gray-500/20";
const PROBLEM = "bg-red-500/15 text-red-600 border-red-500/20";

export function getRentalStatusColor(status: string): string {
  const colors: Record<string, string> = {
    REQUESTED: WAITING,
    AWAITING_PAYMENT: WAITING,
    CONFIRMED: "bg-blue-500/15 text-blue-600 border-blue-500/20",
    ACTIVE: "bg-green-500/15 text-green-600 border-green-500/20",
    RETURN_PENDING: CLOSED,
    COMPLETED: CLOSED,
    DECLINED: CLOSED,
    EXPIRED: CLOSED,
    WITHDRAWN: CLOSED,
    OVERDUE: PROBLEM,
    DISPUTED: PROBLEM,
    CANCELLED: PROBLEM,
  };
  return colors[status] || CLOSED;
}

export function getListingStatusColor(listingStatus: string): string {
  return listingStatus === "PUBLISHED"
    ? "bg-green-500/15 text-green-600 border-green-500/20"
    : "bg-gray-500/15 text-gray-600 border-gray-500/20";
}
