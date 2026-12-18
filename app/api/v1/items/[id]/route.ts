import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";

import { getCurrentUser, requireAuth, guardErrorResponse } from "@/lib/auth-guard";
import { updateItemSchema } from "@/lib/validations";
import { logger } from "@/lib/logger";

// An item promised to a renter must keep its status until that rental ends.
async function hasCommittedRental(itemId: string) {
  const count = await prisma.rental.count({
    where: {
      itemId,
      status: { in: ["CONFIRMED", "ACTIVE"] },
      deletedAt: null,
    },
  });
  return count > 0;
}

function committedRentalResponse() {
  return NextResponse.json(
    { error: "This item has a confirmed or active rental" },
    { status: 409 },
  );
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;

    const item = await prisma.item.findUnique({
      where: { id },
      include: {
        owner: {
          select: {
            id: true,
            fullName: true,
          },
        },
        rentals: {
          where: {
            status: { in: ["CONFIRMED", "ACTIVE"] },
          },
          select: {
            startDate: true,
            endDate: true,
          },
        },
      },
    });

    if (!item) {
      return NextResponse.json({ error: "Item not found" }, { status: 404 });
    }

    const viewer = await getCurrentUser(req);
    if (item.status === "REMOVED") {
      const canSee =
        viewer && (viewer.id === item.ownerId || viewer.role === "ADMIN");
      if (!canSee) {
        return NextResponse.json({ error: "Item not found" }, { status: 404 });
      }
    }

    // Only signed-in users see where to meet.
    const { meetingPoint: _meetingPoint, ...publicItem } = item;
    return NextResponse.json(
      { item: viewer ? item : publicItem },
      { status: 200 },
    );
  } catch (error) {
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;
    logger.error({ err: error }, "GET /api/items/[id] error");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;

    // 1. Check authentication
    const user = await requireAuth(req);

    // 2. Get the existing item
    const existingItem = await prisma.item.findUnique({
      where: { id },
      select: { ownerId: true, ownerType: true },
    });

    if (!existingItem) {
      return NextResponse.json({ error: "Item not found" }, { status: 404 });
    }

    // 3. Check ownership or admin
    const isOwner = existingItem.ownerId === user.id;
    const isAdmin = user.role === "ADMIN";

    if (!isOwner && !isAdmin) {
      return NextResponse.json(
        { error: "Not authorized to edit this item" },
        { status: 403 },
      );
    }

    // 4. Parse and validate request body
    const body = await req.json();
    const parsed = updateItemSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    if (parsed.data.status && (await hasCommittedRental(id))) {
      return committedRentalResponse();
    }

    // 5. Update the item
    const updatedItem = await prisma.item.update({
      where: { id },
      data: parsed.data,
    });

    return NextResponse.json({ item: updatedItem }, { status: 200 });
  } catch (error: any) {
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;
    logger.error({ err: error }, "PATCH /api/items/[id] error");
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

    // 1. Check authentication
    const user = await requireAuth(req);

    // 2. Get the existing item
    const existingItem = await prisma.item.findUnique({
      where: { id },
      select: { ownerId: true, ownerType: true, status: true },
    });

    if (!existingItem) {
      return NextResponse.json({ error: "Item not found" }, { status: 404 });
    }

    // 3. Check ownership or admin
    const isOwner = existingItem.ownerId === user.id;
    const isAdmin = user.role === "ADMIN";

    if (!isOwner && !isAdmin) {
      return NextResponse.json(
        { error: "Not authorized to delete this item" },
        { status: 403 },
      );
    }

    if (await hasCommittedRental(id)) {
      return committedRentalResponse();
    }

    // 4. Soft delete – set status to REMOVED
    const deletedItem = await prisma.item.update({
      where: { id },
      data: { status: "REMOVED" },
    });

    return NextResponse.json(
      { message: "Item removed successfully", item: deletedItem },
      { status: 200 },
    );
  } catch (error: any) {
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;
    logger.error({ err: error }, "DELETE /api/items/[id] error");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
