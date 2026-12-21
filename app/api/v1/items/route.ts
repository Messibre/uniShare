import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAuth, guardErrorResponse } from "@/lib/auth-guard";
import { verificationRequired } from "@/lib/verification";
import { createItemSchema } from "@/lib/validations";
import { OwnerType, ItemStatus } from "@/lib/generated/prisma";
import { getItems, InvalidCursorError } from "@/lib/items";
import { logger } from "@/lib/logger";

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);

    // "mine=true" scopes the listing to the authenticated user's own items.
    // The owner id is taken from the session, never from a client-supplied
    // value, so one user cannot enumerate another user's non-public items.
    let ownerId: string | null = null;
    if (url.searchParams.get("mine") === "true") {
      const user = await requireAuth(req);
      ownerId = user.id;
    }

    const result = await getItems({
      search: url.searchParams.get("search"),
      category: url.searchParams.get("category"),
      minPrice: url.searchParams.get("minPrice"),
      maxPrice: url.searchParams.get("maxPrice"),
      cursor: url.searchParams.get("cursor"),
      limit: url.searchParams.get("limit"),
      campus: url.searchParams.get("campus"),
      ownerId,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (error: any) {
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;
    if (error instanceof InvalidCursorError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    logger.error({ err: error }, "GET /api/items error");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);

    const unverified = verificationRequired(user, "Must verify your ID before listing items");
    if (unverified) return unverified;

    const body = await req.json();
    const parsed = createItemSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const {
      name,
      description,
      category,
      pricePerDay,
      deposit,
      imageUrl,
      meetingPoint,
      ownerType,
    } = parsed.data;

    if (ownerType === "PLATFORM" && user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Only admins can create platform-owned items" },
        { status: 403 },
      );
    }

    let campusId: string | null = parsed.data.campusId ?? null;
    if (!campusId && ownerType === "USER") {
      const owner = await prisma.endUser.findUnique({
        where: { id: user.id },
        select: { campusId: true },
      });
      campusId = owner?.campusId ?? null;
    }
    if (!campusId) {
      return NextResponse.json(
        { error: "Choose the campus where the item is picked up" },
        { status: 400 },
      );
    }

    const itemData = {
      name,
      description,
      category,
      pricePerDay,
      deposit: deposit || 0,
      imageUrl,
      campusId,
      meetingPoint,
      ownerType: ownerType as OwnerType,
      ownerId: ownerType === "PLATFORM" ? null : user.id,
      status: "AVAILABLE" as ItemStatus,
    };

    const item = await prisma.item.create({
      data: itemData,
    });

    return NextResponse.json({ item }, { status: 201 });
  } catch (error: any) {
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;
    logger.error({ err: error }, "POST /api/items error");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
