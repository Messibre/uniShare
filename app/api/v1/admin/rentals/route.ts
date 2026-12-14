import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { RentalStatus, type Prisma } from "@/lib/generated/prisma";
import { guardErrorResponse, requireAdmin } from "@/lib/auth-guard";
import { logger } from "@/lib/logger";
import { pageQuery, parseListParams, toPage } from "@/lib/admin-pagination";

const SORT_FIELDS = ["createdAt", "startDate", "totalPrice"] as const;
const person = { select: { id: true, fullName: true, email: true } };

export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);

    const url = new URL(req.url);
    const params = parseListParams(url, SORT_FIELDS, "createdAt");
    const status = url.searchParams.get("status");
    const userId = url.searchParams.get("userId");

    const where: Prisma.RentalWhereInput = {};
    if (status && status in RentalStatus) where.status = status as RentalStatus;
    if (userId) {
      where.AND = [{ OR: [{ renterId: userId }, { ownerId: userId }] }];
    }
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
        item: { select: { id: true, name: true } },
        renter: person,
        owner: person,
      },
      ...pageQuery(params),
    });
    const { page: rentals, nextCursor } = toPage(rows, params.limit);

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
