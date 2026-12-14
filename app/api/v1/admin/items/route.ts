import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { guardErrorResponse, requireAdmin } from "@/lib/auth-guard";
import { createItemSchema } from "@/lib/validations";
import { logger } from "@/lib/logger";
import { recordAdminChange } from "@/lib/admin-audit";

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

    const { name, description, category, pricePerDay, deposit, imageUrl } =
      parsed.data;

    const item = await prisma.$transaction(async (tx) => {
      const created = await tx.item.create({
        data: {
          name,
          description,
          category,
          pricePerDay,
          deposit: deposit || 0,
          imageUrl,
          ownerType: "PLATFORM",
          ownerId: null,
          status: "AVAILABLE",
        },
      });
      await recordAdminChange(tx, req, admin.id, {
        action: "ITEM_CREATE",
        targetType: "ITEM",
        targetId: created.id,
        after: {
          name: created.name,
          category: created.category,
          pricePerDay: created.pricePerDay,
          deposit: created.deposit,
          status: created.status,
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
