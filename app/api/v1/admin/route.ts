import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { guardErrorResponse, requireAdmin } from "@/lib/auth-guard";
import { logger } from "@/lib/logger";

// Counting a million-row items table is a full scan, so these counts are
// reused for a minute. Kept per server instance; a new platform item can take
// up to a minute to show in the stat.
const ITEM_COUNTS_TTL_MS = 60 * 1000;
let itemCounts: {
  total: number;
  platform: number;
  curated: number;
  expiresAt: number;
} | null = null;

async function getItemCounts() {
  if (itemCounts && Date.now() < itemCounts.expiresAt) return itemCounts;
  const [total, platform, curated] = await Promise.all([
    prisma.item.count(),
    prisma.item.count({ where: { ownerType: "PLATFORM" } }),
    prisma.item.count({ where: { isSynthetic: false } }),
  ]);
  itemCounts = {
    total,
    platform,
    curated,
    expiresAt: Date.now() + ITEM_COUNTS_TTL_MS,
  };
  return itemCounts;
}

export async function GET(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);

    const [totalUsers, totalRentals, pendingRentals, items] = await Promise.all([
      prisma.endUser.count({ where: { deletedAt: null } }),
      prisma.rental.count({ where: { deletedAt: null } }),
      prisma.rental.count({ where: { status: "REQUESTED", deletedAt: null } }),
      getItemCounts(),
    ]);
    const totalItems = items.total;
    const platformItems = items.platform;

    return NextResponse.json(
      {
        stats: {
          totalUsers,
          totalRentals,
          totalItems,
          curatedItems: items.curated,
          pendingRentals,
          platformItems,
        },
        readOnly: admin.isDemoAdmin,
      },
      { status: 200 },
    );
  } catch (error: any) {
    const denied = guardErrorResponse(error);
    if (denied) return denied;
    logger.error({ err: error }, "GET /api/admin error");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
