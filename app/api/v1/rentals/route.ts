import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAuth, guardErrorResponse } from "@/lib/auth-guard";
import { verificationRequired } from "@/lib/verification";
import { createRentalSchema } from "@/lib/validations";
import { RentalStatus } from "@/lib/generated/prisma";
import { logger } from "@/lib/logger";
import { rentalPrice } from "@/lib/money";
import { CONFLICT_MESSAGES, findConflict } from "@/lib/rentals/availability";
import { isListingRequestable } from "@/lib/items";
import { notifyTransition } from "@/lib/notifications";

/**
 * A rental request (B1). It holds no dates: the owner approves first, and
 * only approval holds them. It is refused when a hold, booking or admin block
 * already covers the dates, or when the renter already asked for them.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);

    const unverified = verificationRequired(user, "Must verify your ID before renting");
    if (unverified) return unverified;

    const body = await req.json();
    const parsed = createRentalSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const { itemId, startDate, endDate } = parsed.data;

    const start = new Date(startDate);
    const end = new Date(endDate);
    const now = new Date();

    if (start >= end) {
      return NextResponse.json(
        { error: "End date must be after start date" },
        { status: 400 },
      );
    }

    if (start < now) {
      return NextResponse.json(
        { error: "Start date cannot be in the past" },
        { status: 400 },
      );
    }

    const item = await prisma.item.findUnique({
      where: { id: itemId },
      include: { owner: true },
    });

    if (!item) {
      return NextResponse.json({ error: "Item not found" }, { status: 404 });
    }

    // A paused, withdrawn or removed listing takes no new requests. Whether
    // these dates are free is checked below.
    if (!isListingRequestable(item)) {
      return NextResponse.json(
        { error: "Item is not available for rent" },
        { status: 400 },
      );
    }

    if (item.ownerId === user.id) {
      return NextResponse.json(
        { error: "You cannot rent your own item" },
        { status: 400 },
      );
    }

    const conflict = await findConflict(prisma, { itemId: item.id, start, end, now });
    if (conflict) {
      return NextResponse.json({ error: CONFLICT_MESSAGES[conflict] }, { status: 409 });
    }

    // A second tap, or the same dates asked twice, returns the open request.
    const existing = await prisma.rental.findFirst({
      where: {
        itemId: item.id,
        renterId: user.id,
        deletedAt: null,
        status: { in: ["REQUESTED", "AWAITING_PAYMENT"] },
        startDate: { lt: end },
        endDate: { gt: start },
      },
    });
    if (existing) {
      return NextResponse.json(
        { error: "You already asked for these dates", rental: existing },
        { status: 409 },
      );
    }

    const days = Math.ceil(
      (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
    );
    const totalPrice = rentalPrice(item, days).total;

    // Platform items have no owner. The first admin is recorded as the owner;
    // any admin may answer the request (B4).
    let rentalOwnerId = item.ownerId;
    if (!rentalOwnerId) {
      const admin = await prisma.endUser.findFirst({
        where: { role: "ADMIN" },
        select: { id: true },
        orderBy: { createdAt: "asc" },
      });
      if (!admin) {
        return NextResponse.json(
          { error: "This item cannot be rented right now" },
          { status: 409 },
        );
      }
      rentalOwnerId = admin.id;
    }

    // A new rental has no previous state, so it is not a transition: it is
    // created REQUESTED with its first log line, and the owner hears of it in
    // the same transaction.
    const rental = await prisma.$transaction(async (tx) => {
      const created = await tx.rental.create({
        data: {
          itemId: item.id,
          renterId: user.id,
          ownerId: rentalOwnerId,
          startDate: start,
          endDate: end,
          totalPrice,
          status: "REQUESTED",
          statusLogs: {
            create: {
              oldStatus: null,
              newStatus: "REQUESTED",
              note: "Rental requested",
              actorId: user.id,
            },
          },
        },
      });
      await notifyTransition(tx, { rentalId: created.id, to: "REQUESTED", actorId: user.id });
      return created;
    });

    return NextResponse.json(
      { rental, message: "Request sent. The owner has 24 hours to answer." },
      { status: 201 },
    );
  } catch (error: any) {
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;
    logger.error({ err: error }, "POST /api/rentals error");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}


export async function GET(req: NextRequest) {
  try {
    const userId = req.headers.get("x-user-id");
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const url = new URL(req.url);
    const page = Math.max(1, parseInt(url.searchParams.get("page") || "1"));
    const limit = Math.min(
      100,
      Math.max(1, parseInt(url.searchParams.get("limit") || "10")),
    );
    const skip = (page - 1) * limit;

    const status = url.searchParams.get("status") as RentalStatus | null;
    const startDate = url.searchParams.get("startDate");
    const endDate = url.searchParams.get("endDate");
    const category = url.searchParams.get("category");
    const sortBy = url.searchParams.get("sortBy") || "createdAt";
    const sortOrder =
      url.searchParams.get("sortOrder") === "asc" ? "asc" : "desc";

    // as=renter or as=owner: one side only, so each dashboard tab counts its own.
    const side = url.searchParams.get("as");
    const where: any = {
      ...(side === "renter"
        ? { renterId: userId }
        : side === "owner"
          ? { ownerId: userId }
          : { OR: [{ renterId: userId }, { ownerId: userId }] }),
      // Exclude soft-deleted rentals
      deletedAt: null,
    };

    if (status) {
      where.status = status;
    }

    if (startDate || endDate) {
      where.startDate = {};
      if (startDate) where.startDate.gte = new Date(startDate);
      if (endDate) where.startDate.lte = new Date(endDate);
    }

    if (category) {
      where.item = {
        category: category,
      };
    }

    const orderBy: any = {};
    orderBy[sortBy] = sortOrder;

    const [rentals, total] = await Promise.all([
      prisma.rental.findMany({
        where,
        include: {
          item: {
            include: {
              owner: {
                select: { id: true, fullName: true, email: true },
              },
            },
          },
          renter: {
            select: { id: true, fullName: true, email: true },
          },
          owner: {
            select: { id: true, fullName: true, email: true },
          },
          statusLogs: {
            orderBy: { createdAt: "asc" },
          },
          // What the dashboard needs to say whose turn it is and what is owed.
          disputes: {
            orderBy: { createdAt: "asc" },
            select: { kind: true, status: true },
          },
          refunds: {
            orderBy: { createdAt: "asc" },
            select: { amount: true, reason: true, status: true },
          },
        },
        orderBy,
        skip,
        take: limit,
      }),
      prisma.rental.count({ where }),
    ]);

    return NextResponse.json(
      {
        rentals,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      },
      { status: 200 },
    );
  } catch (error) {
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;
    logger.error({ err: error }, "GET /api/rentals error");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
