import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { guardErrorResponse, requireAdmin } from "@/lib/auth-guard";
import { logger } from "@/lib/logger";

const LIMIT = 50;

// The newest admin changes, for the admin "Activity" tab.
export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);

    const entries = await prisma.adminAuditLog.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: LIMIT,
      select: {
        id: true,
        action: true,
        targetType: true,
        targetId: true,
        before: true,
        after: true,
        createdAt: true,
        admin: { select: { fullName: true, email: true } },
      },
    });

    return NextResponse.json({ entries }, { status: 200 });
  } catch (error) {
    const denied = guardErrorResponse(error);
    if (denied) return denied;
    logger.error({ err: error }, "GET /api/admin/audit error");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
