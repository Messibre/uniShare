import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { env } from "@/lib/env";
import { guardErrorResponse, requireAuth } from "@/lib/auth-guard";
import { logger } from "@/lib/logger";
import { verificationStatus } from "@/lib/verification";

/** FAY-06: the signed-in user's verification state, for the UI. */
export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const row = await prisma.endUser.findUnique({
      where: { id: user.id },
      select: {
        isIdVerified: true,
        verificationMethod: true,
        verifiedAt: true,
        verificationRevokedAt: true,
        identityVerification: { select: { environment: true } },
      },
    });
    if (!row) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    return NextResponse.json({ enabled: env.fayda !== null, ...verificationStatus(row) });
  } catch (error) {
    const denied = guardErrorResponse(error);
    if (denied) return denied;
    logger.error({ err: error }, "GET /api/v1/identity/status error");
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
