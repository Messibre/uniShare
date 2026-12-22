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
            payments: { select: { status: true, depositAmount: true, amount: true } },
          },
        },
      },
    });

    // A dispute keeps admin ids without a relation, so names are read apart.
    const adminIds = disputes.flatMap((d) => d.resolvedById ?? []);
    const admins = adminIds.length
      ? await prisma.endUser.findMany({
          where: { id: { in: adminIds } },
          select: { id: true, fullName: true },
        })
      : [];
    const adminName = new Map(admins.map((a) => [a.id, a.fullName]));

    return NextResponse.json(
      {
        disputes: disputes.map(({ rental: { payments, item, ...rental }, ...dispute }) => ({
          ...dispute,
          resolvedBy: (dispute.resolvedById && adminName.get(dispute.resolvedById)) || null,
          rental: {
            ...rental,
            item: { id: item.id, name: item.name, ownerType: item.ownerType },
            deposit: depositPaid({ item, payments }),
            /** Rent and deposit together, what a cancellation gives back. */
            paid: payments.find((p) => p.status === "SUCCESS")?.amount ?? null,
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
