// What an admin may decide for each kind of dispute, and the words for it.
// Shared by the server and the admin screen, so it imports no server code.

import type { DisputeKind, DisputeResolution } from "@/lib/generated/prisma";

export const DISPUTE_TITLES: Record<DisputeKind, string> = {
  HANDOVER: "Handover objection",
  NO_SHOW: "Second no-show",
  RETURN_CONDITION: "Return condition",
  MISSING_ITEM: "Item not returned",
};

/**
 * The decisions that fit each kind, the usual one first. Before a handover
 * the question is whether the rental goes ahead; after it, who gets the
 * deposit (H5, H6).
 */
export const RESOLUTIONS: Record<DisputeKind, readonly DisputeResolution[]> = {
  HANDOVER: ["HANDED_OVER", "CANCELLED"],
  NO_SHOW: ["CANCELLED", "HANDED_OVER"],
  RETURN_CONDITION: ["FULL_REFUND", "PARTIAL_REFUND", "NO_REFUND"],
  MISSING_ITEM: ["NO_REFUND", "PARTIAL_REFUND", "FULL_REFUND"],
};

export const RESOLUTION_LABELS: Record<DisputeResolution, string> = {
  FULL_REFUND: "Refund the whole deposit to the renter",
  PARTIAL_REFUND: "Give part of the deposit to the lender",
  NO_REFUND: "Give the whole deposit to the lender",
  HANDED_OVER: "The handover happened: the rental goes on",
  CANCELLED: "Cancel the rental: full refund of rent and deposit",
};
