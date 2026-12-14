import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import {
  guardErrorResponse,
  requireAuth,
  requireAdmin,
} from "@/lib/auth-guard";
import { recordAdminChange } from "@/lib/admin-audit";
import { logger } from "@/lib/logger";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;

    const user = await requireAuth(req);

    const rental = await prisma.rental.findUnique({
      where: { id },
      include: {
        item: {
          include: {
            owner: {
              select: {
                id: true,
                fullName: true,
                email: true,
              },
            },
          },
        },
        renter: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
        owner: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
        statusLogs: {
          orderBy: { createdAt: "asc" },
        },
        payments: true,
      },
    });
    if (!rental || rental.deletedAt !== null) {
      return NextResponse.json({ error: "Rental not found" }, { status: 404 });
    }

    if (
      rental.renterId !== user.id &&
      rental.ownerId !== user.id &&
      user.role !== "ADMIN"
    ) {
      return NextResponse.json(
        { error: "Not authorized to view this rental" },
        { status: 403 },
      );
    }

    return NextResponse.json({ rental }, { status: 200 });
  } catch (error: any) {
    if (error.message === "Unauthorized") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    logger.error({ err: error }, "GET /api/rentals/[id] error");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const adminUser = await requireAdmin(req); // still admin-only

    const rental = await prisma.rental.findUnique({
      where: { id },
      include: { item: true },
    });

    if (!rental || rental.deletedAt !== null) {
      return NextResponse.json({ error: "Rental not found" }, { status: 404 });
    }
    if (rental.status === "ACTIVE") {
      return NextResponse.json(
        { error: "can't delete active rental" },
        { status: 403 },
      );
    }
    await prisma.$transaction(async (tx) => {
      // If confirmed, free the item
      if (rental.status === "CONFIRMED") {
        await tx.item.update({
          where: { id: rental.itemId },
          data: { status: "AVAILABLE" },
        });
      }

      // Soft delete – set deletedAt
      const deletedAt = new Date();
      await tx.rental.update({
        where: { id },
        data: { deletedAt },
      });
      await recordAdminChange(tx, req, adminUser.id, {
        action: "RENTAL_DELETE",
        targetType: "RENTAL",
        targetId: id,
        before: { status: rental.status, deletedAt: null },
        after: { status: rental.status, deletedAt: deletedAt.toISOString() },
      });
    });

    return NextResponse.json(
      { message: "Rental soft-deleted successfully" },
      { status: 200 },
    );
  } catch (error: any) {
    if (error.message === "Unauthorized") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (error.message === "Forbidden – Admin access required") {
      return NextResponse.json(
        { error: "Forbidden – Admin only" },
        { status: 403 },
      );
    }
    const denied = guardErrorResponse(error);
    if (denied) return denied;
    logger.error({ err: error }, "DELETE /api/rentals/[id] error");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
