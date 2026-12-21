import { NextRequest, NextResponse } from "next/server";
import { guardErrorResponse, requireAdmin } from "@/lib/auth-guard";
import { buildPayoutBatch } from "@/lib/settlement/payouts";
import { logger } from "@/lib/logger";

/** An admin builds this week's payout batch (F6). Audited. */
export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);
    const result = await buildPayoutBatch({ admin, req });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(
      { created: result.created, blocked: result.blocked.length },
      { status: 200 },
    );
  } catch (error) {
    const denied = guardErrorResponse(error);
    if (denied) return denied;
    logger.error({ err: error }, "POST /api/v1/admin/money/payouts error");
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
