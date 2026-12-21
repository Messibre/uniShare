import { NextRequest, NextResponse } from "next/server";
import { guardErrorResponse, requireAdmin } from "@/lib/auth-guard";
import { markPayoutSent, markSentSchema } from "@/lib/settlement/payouts";
import { logger } from "@/lib/logger";

/** An admin marks a payout sent, with the transfer's reference (F5). Audited. */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const parsed = markSentSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }
    const result = await markPayoutSent({ payoutId: id, admin, req, ...parsed.data });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ message: "Payout marked sent" }, { status: 200 });
  } catch (error) {
    const denied = guardErrorResponse(error);
    if (denied) return denied;
    logger.error({ err: error }, "PATCH /api/v1/admin/money/payouts/[id] error");
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
