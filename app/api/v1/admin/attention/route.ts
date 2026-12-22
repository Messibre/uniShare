import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { guardErrorResponse, requireAdmin } from "@/lib/auth-guard";
import { logger } from "@/lib/logger";
import { startOfUtcDay } from "@/lib/rentals/transitions";

const DAY_MS = 24 * 60 * 60 * 1000;

// What needs an admin now, for the queue at the top of the admin page.
export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);

    const since = new Date(Date.now() - DAY_MS);
    const [
      pendingRentals,
      unverifiedUsers,
      refundsOwed,
      payoutsOwed,
      failedPayments24h,
      openDisputes,
      overdueRentals,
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
      // Overdue (C2): marked, or past its end day before the daily job runs.
      prisma.rental.count({
        where: {
          deletedAt: null,
          OR: [
            { status: "OVERDUE" },
            { status: "ACTIVE", endDate: { lt: startOfUtcDay(Date.now()) } },
          ],
        },
      }),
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
