import { NextRequest, NextResponse } from "next/server";
import { requireAuth, guardErrorResponse } from "@/lib/auth-guard";
import { rentalReportSchema, type RentalReport } from "@/lib/validations";
import {
  confirmCondition,
  objectToHandover,
  reportMissingItem,
  reportNoShow,
} from "@/lib/rentals/reports";
import type { ActionResult, User } from "@/lib/rentals/actions";
import { logger } from "@/lib/logger";

function file(rentalId: string, user: User, report: RentalReport): Promise<ActionResult> {
  switch (report.type) {
    case "HANDOVER_OBJECTION":
      return objectToHandover({ rentalId, user, note: report.note });
    case "NO_SHOW":
      return reportNoShow({
        rentalId,
        user,
        note: report.note,
        newStartDate: report.newStartDate ? new Date(report.newStartDate) : undefined,
      });
    case "CONDITION":
      return confirmCondition({
        rentalId,
        user,
        verdict: report.verdict,
        note: report.note,
        photoUrl: report.photoUrl,
      });
    case "MISSING_ITEM":
      return reportMissingItem({ rentalId, user, note: report.note });
  }
}

// A side reports something about a paid rental. See lib/rentals/reports.ts.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);

    const parsed = rentalReportSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const result = await file(id, user, parsed.data);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ rental: result.rental }, { status: 200 });
  } catch (error) {
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;
    logger.error({ err: error }, "POST /api/v1/rentals/[id]/reports error");
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
