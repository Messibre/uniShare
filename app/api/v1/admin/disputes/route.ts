import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { guardErrorResponse, requireAdmin } from "@/lib/auth-guard";
import { depositPaid } from "@/lib/rentals/disputes";
import { logger } from "@/lib/logger";

const SHOWN = 100;
const party = { select: { id: true, fullName: true, email: true, phone: true } };

/**
 * Disputes for the admin screen: open ones oldest first (they have waited
 * longest), or the latest decided ones. Each comes with what an admin needs
 * to decide: both sides, the dates, each side's condition report and the
 * deposit paid.
 */
export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);
    const open = req.nextUrl.searchParams.get("status") !== "RESOLVED";

    const disputes = await prisma.dispute.findMany({
      where: { status: open ? "OPEN" : "RESOLVED" },
      orderBy: open ? { createdAt: "asc" } : { resolvedAt: "desc" },
      take: SHOWN,
      include: {
        rental: {
          select: {
            id: true,
            status: true,
            renterId: true,
            ownerId: true,
            startDate: true,
            endDate: true,
            handoverAt: true,
            returnedAt: true,
            renterCondition: true,
            renterConditionNote: true,
            renterConditionPhotoUrl: true,
            ownerCondition: true,
            ownerConditionNote: true,
            ownerConditionPhotoUrl: true,
            item: { select: { id: true, name: true, ownerType: true, deposit: true } },
            renter: party,
            owner: party,
            payments: { select: { type: true, status: true, amount: true } },
          },
        },
      },
    });

    return NextResponse.json(
      {
        disputes: disputes.map(({ rental: { payments, item, ...rental }, ...dispute }) => ({
          ...dispute,
          rental: {
            ...rental,
            item: { id: item.id, name: item.name, ownerType: item.ownerType },
            deposit: depositPaid({ item, payments }),
          },
        })),
      },
      { status: 200 },
    );
  } catch (error) {
    const denied = guardErrorResponse(error);
    if (denied) return denied;
    logger.error({ err: error }, "GET /api/v1/admin/disputes error");
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
