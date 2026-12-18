import { NextRequest, NextResponse } from "next/server";
import { guardErrorResponse, requireAdmin } from "@/lib/auth-guard";
import prisma from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { recordAdminChange } from "@/lib/admin-audit";

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;

    const admin = await requireAdmin(req);

    const item = await prisma.item.findUnique({
      where: { id },
      select: { id: true, status: true, listingStatus: true },
    });

    if (!item) {
      return NextResponse.json({ error: "Item not found" }, { status: 404 });
    }

    if (item.listingStatus === "REMOVED") {
      return NextResponse.json(
        { error: "Item already removed" },
        { status: 409 },
      );
    }

    await prisma.$transaction(async (tx) => {
      // status REMOVED is kept for code that still reads it (rentals,
      // payments) until it reads listingStatus instead.
      const removed = { status: "REMOVED", listingStatus: "REMOVED" } as const;
      await tx.item.update({ where: { id }, data: removed });
      await recordAdminChange(tx, req, admin.id, {
        action: "ITEM_REMOVE",
        targetType: "ITEM",
        targetId: id,
        before: { status: item.status, listingStatus: item.listingStatus },
        after: removed,
      });
    });

    return NextResponse.json(
      { message: "Item removed successfully" },
      { status: 200 },
    );
  } catch (error: any) {
    const denied = guardErrorResponse(error);
    if (denied) return denied;
    logger.error({ err: error }, "DELETE /admin/items/[id] error");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
