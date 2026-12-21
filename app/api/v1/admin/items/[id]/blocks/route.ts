import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { guardErrorResponse, requireAdmin } from "@/lib/auth-guard";
import { recordAdminChange } from "@/lib/admin-audit";
import { blockingRentalWhere } from "@/lib/rentals/availability";
import { lockItem } from "@/lib/rentals/write";
import { logger } from "@/lib/logger";

type Context = { params: Promise<{ id: string }> };

const blockSchema = z
  .object({
    startDate: z.string().datetime("Invalid start date"),
    endDate: z.string().datetime("Invalid end date"),
    reason: z.string().trim().min(1, "Give a reason").max(200),
  })
  .refine((b) => new Date(b.endDate) > new Date(b.startDate), {
    message: "End date must be after start date",
    path: ["endDate"],
  });

function serverError(error: unknown, route: string) {
  const denied = guardErrorResponse(error);
  if (denied) return denied;
  logger.error({ err: error }, `${route} /admin/items/[id]/blocks error`);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}

/** The item's blocked periods, soonest first. */
export async function GET(req: NextRequest, { params }: Context) {
  try {
    const { id } = await params;
    await requireAdmin(req);
    const blocks = await prisma.availabilityBlock.findMany({
      where: { itemId: id },
      orderBy: { startDate: "asc" },
    });
    return NextResponse.json({ blocks }, { status: 200 });
  } catch (error) {
    return serverError(error, "GET");
  }
}

/**
 * Takes the item off rent for [startDate, endDate), such as for maintenance.
 * Refused while a hold or booking covers any of those dates: an admin cancels
 * that rental first, so nobody loses a booking without a recorded reason.
 */
export async function POST(req: NextRequest, { params }: Context) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);

    const parsed = blockSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }
    const start = new Date(parsed.data.startDate);
    const end = new Date(parsed.data.endDate);

    const item = await prisma.item.findUnique({ where: { id }, select: { id: true } });
    if (!item) return NextResponse.json({ error: "Item not found" }, { status: 404 });

    const result = await prisma.$transaction(async (tx) => {
      // Approvals take the same lock, so no hold can slip in after this check.
      await lockItem(tx, id);
      const clash = await tx.rental.findFirst({
        where: {
          AND: [blockingRentalWhere(new Date()), { itemId: id }],
          startDate: { lt: end },
          endDate: { gt: start },
        },
        select: { id: true },
      });
      if (clash) return { clash };
      const block = await tx.availabilityBlock.create({
        data: { itemId: id, startDate: start, endDate: end, reason: parsed.data.reason, createdById: admin.id },
      });
      await recordAdminChange(tx, req, admin.id, {
        action: "ITEM_BLOCK_DATES",
        targetType: "ITEM",
        targetId: id,
        after: { blockId: block.id, startDate: parsed.data.startDate, endDate: parsed.data.endDate, reason: block.reason },
      });
      return { block };
    });

    if ("clash" in result) {
      return NextResponse.json(
        { error: "A hold or booking covers these dates. Cancel it first.", rentalId: result.clash?.id },
        { status: 409 },
      );
    }
    return NextResponse.json({ block: result.block }, { status: 201 });
  } catch (error) {
    return serverError(error, "POST");
  }
}

/** Gives the dates back: DELETE ?blockId=<id>. */
export async function DELETE(req: NextRequest, { params }: Context) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const blockId = req.nextUrl.searchParams.get("blockId");
    if (!blockId) return NextResponse.json({ error: "blockId is required" }, { status: 400 });

    const block = await prisma.availabilityBlock.findFirst({ where: { id: blockId, itemId: id } });
    if (!block) return NextResponse.json({ error: "Block not found" }, { status: 404 });

    await prisma.$transaction(async (tx) => {
      await tx.availabilityBlock.delete({ where: { id: blockId } });
      await recordAdminChange(tx, req, admin.id, {
        action: "ITEM_UNBLOCK_DATES",
        targetType: "ITEM",
        targetId: id,
        before: {
          blockId,
          startDate: block.startDate.toISOString(),
          endDate: block.endDate.toISOString(),
          reason: block.reason,
        },
      });
    });
    return NextResponse.json({ message: "Dates unblocked" }, { status: 200 });
  } catch (error) {
    return serverError(error, "DELETE");
  }
}
