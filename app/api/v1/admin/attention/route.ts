import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { guardErrorResponse, requireAdmin } from "@/lib/auth-guard";
import { logger } from "@/lib/logger";
import { respondBy } from "@/lib/rentals/transitions";
import { overdueWhere, openRequestsWhere } from "../where";

const DAY_MS = 24 * 60 * 60 * 1000;
const rentalNames = {
  item: { select: { name: true } },
  renter: { select: { fullName: true } },
};
type NamedRental = { item: { name: string }; renter: { fullName: string } };
const rentalLabel = (r: NamedRental) => `${r.item.name}, ${r.renter.fullName}`;

// What needs an admin now, for the queue at the top of the admin page.
export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);

    const now = Date.now();
    const since = new Date(now - DAY_MS);
    const overdue = { deletedAt: null, ...overdueWhere(now) };
    const platform = { deletedAt: null, ...openRequestsWhere("PLATFORM", now) };
    const [
      pendingRentals,
      unverifiedUsers,
      refundsOwed,
      payoutsOwed,
      failedPayments24h,
      openDisputes,
      overdueRentals,
      platformRequests,
      ownerRequests,
    ] = await Promise.all([
      prisma.rental.count({ where: { status: "REQUESTED", deletedAt: null } }),
      prisma.endUser.count({ where: { isIdVerified: false, deletedAt: null } }),
      // Money to send by hand (F5), listed on /admin/money.
      prisma.refund.count({ where: { status: "OWED" } }),
      prisma.payout.count({ where: { status: "OWED" } }),
      prisma.payment.count({
        where: { status: "FAILED", createdAt: { gte: since } },
      }),
      prisma.dispute.count({ where: { status: "OPEN" } }),
      prisma.rental.count({ where: overdue }),
      prisma.rental.count({ where: platform }),
      prisma.rental.count({ where: { deletedAt: null, ...openRequestsWhere("USER", now) } }),
    ]);

    // The one that has waited longest in each group, so the queue can sort
    // itself and say what is behind the number.
    const [request, late, dispute, refund, payout] = await Promise.all([
      platformRequests
        ? prisma.rental.findFirst({
            where: platform,
            orderBy: { createdAt: "asc" },
            select: { createdAt: true, ...rentalNames },
          })
        : null,
      overdueRentals
        ? prisma.rental.findFirst({
            where: overdue,
            orderBy: { endDate: "asc" },
            select: { endDate: true, ...rentalNames },
          })
        : null,
      openDisputes
        ? prisma.dispute.findFirst({
            where: { status: "OPEN" },
            orderBy: { createdAt: "asc" },
            select: { createdAt: true, rental: { select: rentalNames } },
          })
        : null,
      refundsOwed
        ? prisma.refund.findFirst({
            where: { status: "OWED" },
            orderBy: { createdAt: "asc" },
            select: { createdAt: true, rental: { select: rentalNames } },
          })
        : null,
      payoutsOwed
        ? prisma.payout.findFirst({
            where: { status: "OWED" },
            orderBy: { createdAt: "asc" },
            select: { createdAt: true, lender: { select: { fullName: true } } },
          })
        : null,
    ]);

    return NextResponse.json(
      {
        attention: {
          pendingRentals,
          unverifiedUsers,
          refundsOwed,
          payoutsOwed,
          failedPayments24h,
          openDisputes,
          overdueRentals,
          platformRequests,
          ownerRequests,
          oldest: {
            platformRequests: request && {
              at: respondBy(request.createdAt),
              label: rentalLabel(request),
            },
            overdueRentals: late && { at: late.endDate, label: rentalLabel(late) },
            openDisputes: dispute && {
              at: dispute.createdAt,
              label: rentalLabel(dispute.rental),
            },
            refundsOwed: refund && {
              at: refund.createdAt,
              label: rentalLabel(refund.rental),
            },
            payoutsOwed: payout && {
              at: payout.createdAt,
              label: payout.lender.fullName,
            },
          },
        },
      },
      { status: 200 },
    );
  } catch (error) {
    const denied = guardErrorResponse(error);
    if (denied) return denied;
    logger.error({ err: error }, "GET /api/admin/attention error");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
