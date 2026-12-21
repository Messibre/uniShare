import { NextRequest, NextResponse } from "next/server";
import { guardErrorResponse, requireAdmin } from "@/lib/auth-guard";
import { resolveDisputeSchema } from "@/lib/validations";
import { resolveDispute } from "@/lib/rentals/disputes";
import { logger } from "@/lib/logger";

/** An admin decides a dispute, with a reason (H5, H6). Audited. */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);

    const parsed = resolveDisputeSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const result = await resolveDispute({ disputeId: id, admin, req, ...parsed.data });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ message: "Dispute resolved" }, { status: 200 });
  } catch (error) {
    const denied = guardErrorResponse(error);
    if (denied) return denied;
    logger.error({ err: error }, "PATCH /api/v1/admin/disputes/[id] error");
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
