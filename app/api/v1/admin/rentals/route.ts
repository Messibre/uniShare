import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { RentalStatus, type Prisma } from "@/lib/generated/prisma";
import { guardErrorResponse, requireAdmin } from "@/lib/auth-guard";
import { logger } from "@/lib/logger";
import { pageQuery, parseListParams, toPage } from "@/lib/admin-pagination";
import { overdueWhere, openRequestsWhere } from "../where";

const SORT_FIELDS = ["createdAt", "startDate", "totalPrice"] as const;
/** The state worth showing when a rental was paid for more than once. */
const PAYMENT_ORDER = ["SUCCESS", "NEEDS_REFUND", "PENDING", "FAILED"] as const;
const person = { select: { id: true, fullName: true, email: true } };

export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);

    const url = new URL(req.url);
    const params = parseListParams(url, SORT_FIELDS, "createdAt");
    const status = url.searchParams.get("status");
    const userId = url.searchParams.get("userId");

    const ownerType = url.searchParams.get("ownerType");

    // A deleted rental has no page to open.
    const where: Prisma.RentalWhereInput = { deletedAt: null };
    const and: Prisma.RentalWhereInput[] = [];
    if (status === "OVERDUE") {
      and.push(overdueWhere());
    } else if (status === "REQUESTED" && (ownerType === "PLATFORM" || ownerType === "USER")) {
      and.push(openRequestsWhere(ownerType));
    } else if (status && status in RentalStatus) {
      where.status = status as RentalStatus;
    }
    if (userId) and.push({ OR: [{ renterId: userId }, { ownerId: userId }] });
    if (and.length > 0) where.AND = and;
    if (params.search) {
      const term = { contains: params.search, mode: "insensitive" as const };
      where.OR = [
        { item: { name: term } },
        { renter: { fullName: term } },
        { renter: { email: term } },
        { owner: { fullName: term } },
      ];
    }

    const rows = await prisma.rental.findMany({
      where,
      include: {
        item: { select: { id: true, name: true, ownerType: true } },
        renter: person,
        owner: person,
        payments: { select: { status: true } },
        refunds: { select: { status: true } },
      },
      ...pageQuery(params),
    });
    const { page, nextCursor } = toPage(rows, params.limit);
    const rentals = page.map(({ payments, refunds, ...rental }) => ({
      ...rental,
      payment: PAYMENT_ORDER.find((s) => payments?.some((p) => p.status === s)) ?? null,
      refundOwed: refunds?.some((r) => r.status === "OWED") ?? false,
      refundSent: refunds?.some((r) => r.status === "SENT") ?? false,
    }));

    return NextResponse.json({ rentals, nextCursor }, { status: 200 });
  } catch (error) {
    const denied = guardErrorResponse(error);
    if (denied) return denied;
    logger.error({ err: error }, "GET /api/admin/rentals error");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
