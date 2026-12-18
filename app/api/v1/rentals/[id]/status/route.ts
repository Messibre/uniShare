import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAuth, guardErrorResponse } from "@/lib/auth-guard";
import { updateRentalStatusSchema } from "@/lib/validations";
import { logger } from "@/lib/logger";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;

    const user = await requireAuth(req);

    const rental = await prisma.rental.findUnique({
      where: { id },
      include: { item: true },
    });

    if (!rental) {
      return NextResponse.json({ error: "Rental not found" }, { status: 404 });
    }

    if (rental.deletedAt !== null) {
      return NextResponse.json(
        { error: "Rental has been deleted" },
        { status: 404 },
      );
    }

    const isOwner = rental.ownerId === user.id;
    const isRenter = rental.renterId === user.id;
    const isAdmin = user.role === "ADMIN";

    if (!isOwner && !isRenter && !isAdmin) {
      return NextResponse.json(
        { error: "Not authorized to update this rental" },
        { status: 403 },
      );
    }

    const body = await req.json();
    const parsed = updateRentalStatusSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const { status: newStatus, note } = parsed.data;

    if (isRenter && !isOwner && !isAdmin) {
      // Renter can only cancel
      if (newStatus !== "CANCELLED") {
        return NextResponse.json(
          { error: "Renter can only cancel the rental" },
          { status: 403 },
        );
      }

      if (!["PENDING", "CONFIRMED"].includes(rental.status)) {
        return NextResponse.json(
          { error: "Rental cannot be cancelled at this stage" },
          { status: 400 },
        );
      }
    }

    const validTransitions: Record<string, string[]> = {
      PENDING: ["CONFIRMED", "CANCELLED"],
      CONFIRMED: ["ACTIVE", "CANCELLED"],
      ACTIVE: ["RETURNED", "OVERDUE"],
      RETURNED: [],
      OVERDUE: ["RETURNED"],
      CANCELLED: [],
    };

    if (!validTransitions[rental.status]?.includes(newStatus)) {
      return NextResponse.json(
        { error: `Invalid status transition: ${rental.status} → ${newStatus}` },
        { status: 400 },
      );
    }

    // Pickup can't happen before the rental's first day. Start dates are
    // stored as UTC midnight of the chosen day.
    if (newStatus === "ACTIVE") {
      const startDay = new Date(rental.startDate);
      startDay.setUTCHours(0, 0, 0, 0);
      if (Date.now() < startDay.getTime()) {
        return NextResponse.json(
          { error: "The item can't be picked up before its start date" },
          { status: 400 },
        );
      }
    }

    if (newStatus === "CONFIRMED") {
      const paid = await prisma.payment.findFirst({
        where: { rentalId: rental.id, status: "SUCCESS" },
      });
      if (!paid) {
        return NextResponse.json(
          { error: "Rental can only be confirmed once payment is completed" },
          { status: 400 },
        );
      }
    }

    if (newStatus === "ACTIVE" && rental.status !== "CONFIRMED") {
      return NextResponse.json(
        { error: "Rental must be confirmed before becoming active" },
        { status: 400 },
      );
    }

    if (
      newStatus === "RETURNED" &&
      rental.status !== "ACTIVE" &&
      rental.status !== "OVERDUE"
    ) {
      return NextResponse.json(
        { error: "Rental must be active or overdue to be returned" },
        { status: 400 },
      );
    }

    // Only CONFIRMED/ACTIVE/OVERDUE rentals hold the item as RENTED, so only
    // they release it. Cancelling a PENDING request must not free an item that
    // another confirmed rental holds. A REMOVED listing (taken down, or its
    // owner deleted their account) stays removed either way.
    const releasesItem =
      (newStatus === "CANCELLED" && rental.status === "CONFIRMED") ||
      newStatus === "RETURNED";

    const updatedRental = await prisma.$transaction(async (tx) => {
      // Compare-and-set: apply only if no other request changed the status
      // since it was read above.
      const { count } = await tx.rental.updateMany({
        where: { id, status: rental.status },
        data: {
          status: newStatus,
          ...(newStatus === "RETURNED" ? { returnedAt: new Date() } : {}),
        },
      });
      if (count === 0) return null;

      if (newStatus === "CONFIRMED") {
        await tx.item.updateMany({
          where: { id: rental.itemId, status: { not: "REMOVED" } },
          data: { status: "RENTED" },
        });
      }

      if (releasesItem) {
        await tx.item.updateMany({
          where: { id: rental.itemId, status: { not: "REMOVED" } },
          data: { status: "AVAILABLE" },
        });
      }

      await tx.rentalStatusLog.create({
        data: {
          rentalId: rental.id,
          oldStatus: rental.status,
          newStatus,
          note: note || `Status changed from ${rental.status} to ${newStatus}`,
        },
      });

      return tx.rental.findUnique({ where: { id } });
    });

    if (!updatedRental) {
      return NextResponse.json(
        { error: "This rental was changed by someone else. Reload and try again." },
        { status: 409 },
      );
    }

    return NextResponse.json(
      {
        rental: updatedRental,
        message: `Status updated to ${newStatus}`,
      },
      { status: 200 },
    );
  } catch (error: any) {
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;

    logger.error({ err: error }, "PATCH /api/rentals/[id]/status error");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
