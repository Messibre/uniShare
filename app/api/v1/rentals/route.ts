import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAuth, guardErrorResponse } from "@/lib/auth-guard";
import { verificationRequired } from "@/lib/verification";
import { createRentalSchema } from "@/lib/validations";
import { RentalStatus } from "@/lib/generated/prisma";
import { logger } from "@/lib/logger";
import { expireUnpaidRentals } from "@/lib/rental-expiry";
import { rentalPrice } from "@/lib/money";

const ALREADY_BOOKED = "Item is already booked for these dates";

// rentals_no_overlap (migration 20261213123000) rejects a booking that races
// past the overlap pre-check. Prisma surfaces the Postgres message, which names
// the constraint.
function isOverlapViolation(error: unknown) {
  const err = error as { message?: unknown; meta?: unknown } | null;
  const text = `${String(err?.message ?? "")} ${JSON.stringify(err?.meta ?? {})}`;
  return text.includes("rentals_no_overlap");
}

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

    if (start >= end) {
      return NextResponse.json(
        { error: "End date must be after start date" },
        { status: 400 },
      );
    }

    if (start < new Date()) {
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

    if (item.status !== "AVAILABLE") {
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

    // Unpaid requests past their deadline must not block these dates. The
    // daily cron sweeps the rest; this keeps booking correct between runs.
    await expireUnpaidRentals({ itemId: item.id });

    const overlappingRental = await prisma.rental.findFirst({
      where: {
        itemId: item.id,
        status: { in: ["PENDING", "CONFIRMED", "ACTIVE"] },
        deletedAt: null,
        // Half-open [start, end): a booking may start the moment another ends.
        startDate: { lt: end },
        endDate: { gt: start },
      },
    });

    if (overlappingRental) {
      return NextResponse.json({ error: ALREADY_BOOKED }, { status: 409 });
    }

    const days = Math.ceil(
      (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
    );
    const totalPrice = rentalPrice(item, days).total;

    // Platform items have no owner; an admin acts as the owner so the rental
    // can be activated and returned from the admin side.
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

    const rental = await prisma.rental.create({
      data: {
        itemId: item.id,
        renterId: user.id,
        ownerId: rentalOwnerId,
        startDate: start,
        endDate: end,
        totalPrice,
        status: "PENDING",
      },
    });

    await prisma.rentalStatusLog.create({
      data: {
        rentalId: rental.id,
        oldStatus: null,
        newStatus: "PENDING",
        note: "Rental requested",
      },
    });

    return NextResponse.json(
      { rental, message: "Rental requested successfully" },
      { status: 201 },
    );
  } catch (error: any) {
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;
    if (isOverlapViolation(error)) {
      return NextResponse.json({ error: ALREADY_BOOKED }, { status: 409 });
    }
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

    const where: any = {
      OR: [{ renterId: userId }, { ownerId: userId }],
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
