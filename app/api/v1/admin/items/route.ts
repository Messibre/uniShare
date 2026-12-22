import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { guardErrorResponse, requireAdmin } from "@/lib/auth-guard";
import { createItemSchema } from "@/lib/validations";
import { toMoney } from "@/lib/money";
import { logger } from "@/lib/logger";
import { recordAdminChange } from "@/lib/admin-audit";
import { pageQuery, parseListParams, toPage } from "@/lib/admin-pagination";
import { BLOCKING_STATUSES } from "@/lib/rentals/transitions";

// Platform items are 500k rows. Only createdAt is offered as a sort: with
// ownerId IS NULL it walks items_owner_idx, so every page is an index seek.
const SORT_FIELDS = ["createdAt"] as const;

export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);

    const params = parseListParams(new URL(req.url), SORT_FIELDS, "createdAt");
    const rows = await prisma.item.findMany({
      where: {
        ownerType: "PLATFORM",
        ownerId: null,
        ...(params.search && {
          name: { contains: params.search, mode: "insensitive" as const },
        }),
      },
      select: {
        id: true,
        name: true,
        category: true,
        pricePerDay: true,
        deposit: true,
        listingStatus: true,
        isSynthetic: true,
        isDemo: true,
        imageUrl: true,
        campusId: true,
        createdAt: true,
        // Rentals a removal would not stop, for its warning.
        _count: {
          select: {
            rentals: {
              where: { status: { in: [...BLOCKING_STATUSES] }, deletedAt: null },
            },
          },
        },
      },
      ...pageQuery(params),
    });
    const { page, nextCursor } = toPage(rows, params.limit);
    const items = page.map(({ _count, ...item }) => ({
      ...item,
      openRentals: _count?.rentals ?? 0,
    }));

    return NextResponse.json({ items, nextCursor }, { status: 200 });
  } catch (error) {
    const denied = guardErrorResponse(error);
    if (denied) return denied;
    logger.error({ err: error }, "GET /api/admin/items error");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);

    const body = await req.json();
    const parsed = createItemSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const {
      name,
      description,
      category,
      pricePerDay,
      deposit,
      imageUrl,
      campusId,
      meetingPoint,
    } = parsed.data;
    if (!campusId) {
      return NextResponse.json(
        { error: "Choose the campus where the item is picked up" },
        { status: 400 },
      );
    }

    const item = await prisma.$transaction(async (tx) => {
      const created = await tx.item.create({
        data: {
          name,
          description,
          category,
          pricePerDay,
          deposit: deposit || 0,
          imageUrl,
          campusId,
          meetingPoint,
          ownerType: "PLATFORM",
          ownerId: null,
        },
      });
      await recordAdminChange(tx, req, admin.id, {
        action: "ITEM_CREATE",
        targetType: "ITEM",
        targetId: created.id,
        after: {
          name: created.name,
          category: created.category,
          pricePerDay: toMoney(created.pricePerDay),
          deposit: created.deposit === null ? null : toMoney(created.deposit),
          listingStatus: created.listingStatus,
        },
      });
      return created;
    });

    return NextResponse.json({ item }, { status: 201 });
  } catch (error: any) {
    const denied = guardErrorResponse(error);
    if (denied) return denied;
    logger.error({ err: error }, "POST /api/admin/items error");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
