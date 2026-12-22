import { NextRequest, NextResponse } from "next/server";
import { requireAuth, guardErrorResponse } from "@/lib/auth-guard";
import { updateRentalStatusSchema } from "@/lib/validations";
import { changeRentalStatus } from "@/lib/rentals/actions";
import { logger } from "@/lib/logger";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);

    const parsed = updateRentalStatusSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const { status, note } = parsed.data;
    const result = await changeRentalStatus({ rentalId: id, user, to: status, note });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(
      { rental: result.rental, message: `Status updated to ${status}` },
      { status: 200 },
    );
  } catch (error) {
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;
    logger.error({ err: error }, "PATCH /api/rentals/[id]/status error");
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
