import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { guardErrorResponse, requireAuth } from "@/lib/auth-guard";
import { payoutAccountSchema } from "@/lib/settlement/account";
import { logger } from "@/lib/logger";

const FIELDS = { method: true, accountName: true, accountNumber: true, bankName: true } as const;

/** The signed-in user's payout account (F7), in full: it is their own. */
export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const account = await prisma.payoutAccount.findUnique({
      where: { userId: user.id },
      select: FIELDS,
    });
    return NextResponse.json({ account }, { status: 200 });
  } catch (error) {
    const denied = guardErrorResponse(error);
    if (denied) return denied;
    logger.error({ err: error }, "GET /api/v1/payouts/account error");
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/** Saves where the user is paid. Required before a payout is built for them. */
export async function PUT(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const parsed = payoutAccountSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }
    const account = await prisma.payoutAccount.upsert({
      where: { userId: user.id },
      create: { userId: user.id, ...parsed.data },
      update: parsed.data,
      select: FIELDS,
    });
    return NextResponse.json({ account }, { status: 200 });
  } catch (error) {
    const denied = guardErrorResponse(error);
    if (denied) return denied;
    logger.error({ err: error }, "PUT /api/v1/payouts/account error");
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
