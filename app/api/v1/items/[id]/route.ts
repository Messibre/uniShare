import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";

import { getCurrentUser, requireAuth, guardErrorResponse } from "@/lib/auth-guard";
import { updateItemSchema } from "@/lib/validations";
import { unavailableRanges } from "@/lib/rentals/availability";
import { logger } from "@/lib/logger";

// An item promised to a renter keeps its status, and stays listed, until that
// rental ends.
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
    {
      error:
        "This item has a confirmed or active rental. Try again after it ends.",
    },
    { status: 409 },
  );
}

// Owners can neither relist nor withdraw (and later relist) a listing an
// admin removed.
function adminRemovedResponse() {
  return NextResponse.json(
    { error: "An admin removed this listing, so it cannot be changed" },
    { status: 403 },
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
    // A paused listing stays visible (its link explains itself); a withdrawn
    // or removed one is gone for everyone but its owner and admins.
    if (item.listingStatus === "WITHDRAWN" || item.listingStatus === "REMOVED") {
      const canSee =
        viewer && (viewer.id === item.ownerId || viewer.role === "ADMIN");
      if (!canSee) {
        return NextResponse.json({ error: "Item not found" }, { status: 404 });
      }
    }

    const unavailable = await unavailableRanges(prisma, id, new Date());

    // Only signed-in users see where to meet.
    const { meetingPoint: _meetingPoint, ...publicItem } = item;
    return NextResponse.json(
      { item: { ...(viewer ? item : publicItem), unavailable } },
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
      select: { ownerId: true, ownerType: true, listingStatus: true },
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

    const { listingStatus } = parsed.data;
    if (listingStatus && existingItem.listingStatus === "REMOVED") {
      return adminRemovedResponse();
    }
    // Pausing is fine with a booking ahead; withdrawing is not.
    if (listingStatus === "WITHDRAWN" && (await hasCommittedRental(id))) {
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
      select: { ownerId: true, ownerType: true, listingStatus: true },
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

    if (existingItem.listingStatus === "REMOVED") {
      return adminRemovedResponse();
    }

    if (await hasCommittedRental(id)) {
      return committedRentalResponse();
    }

    // 4. Withdraw the listing. REMOVED is left to admins.
    const deletedItem = await prisma.item.update({
      where: { id },
      data: { listingStatus: "WITHDRAWN" },
    });

    return NextResponse.json(
      { message: "Listing withdrawn", item: deletedItem },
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
