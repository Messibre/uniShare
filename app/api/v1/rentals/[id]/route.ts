import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import {
  guardErrorResponse,
  requireAuth,
  requireAdmin,
} from "@/lib/auth-guard";
import { recordAdminChange } from "@/lib/admin-audit";
import { logger } from "@/lib/logger";
import { sharesPhoneNumbers } from "@/lib/rentals/transitions";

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
            phone: true,
          },
        },
        owner: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
          },
        },
        statusLogs: {
          orderBy: { createdAt: "asc" },
        },
        payments: true,
        refunds: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            amount: true,
            reason: true,
            status: true,
            sentAt: true,
            createdAt: true,
          },
        },
        disputes: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            kind: true,
            status: true,
            notes: true,
            resolution: true,
            depositToLender: true,
            reason: true,
            createdAt: true,
            resolvedAt: true,
          },
        },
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

    // Phone numbers only once the booking is paid (H3).
    const phones = sharesPhoneNumbers(rental.status);
    const withPhone = <T extends { phone: string | null }>(party: T) => ({
      ...party,
      phone: phones ? party.phone : null,
    });
    return NextResponse.json(
      { rental: { ...rental, renter: withPhone(rental.renter), owner: withPhone(rental.owner) } },
      { status: 200 },
    );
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
    // A deleted rental blocks no dates, so the item needs no change.
    await prisma.$transaction(async (tx) => {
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
