import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { guardErrorResponse, requireAdmin } from "@/lib/auth-guard";
import { logger } from "@/lib/logger";
import { recordAdminChange } from "@/lib/admin-audit";

const MAX_REASON_LENGTH = 500;

/**
 * V7 / FAY-13: the manual override. Needs a reason, records the method as
 * ADMIN_MANUAL (or NONE when unverifying) and writes the audit log.
 * Unverifying also marks the verification removed (FAY-15).
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);

    const body = await req.json();
    const { verified } = body;
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";

    if (typeof verified !== "boolean") {
      return NextResponse.json(
        { error: "verified must be a boolean" },
        { status: 400 },
      );
    }
    if (!reason || reason.length > MAX_REASON_LENGTH) {
      return NextResponse.json(
        { error: `A reason of 1 to ${MAX_REASON_LENGTH} characters is required` },
        { status: 400 },
      );
    }

    const user = await prisma.$transaction(async (tx) => {
      // A deleted account cannot be verified or unverified.
      const before = await tx.endUser.findUnique({
        where: { id, deletedAt: null },
        select: { isIdVerified: true, verificationMethod: true },
      });
      if (!before) return null;
      const updated = await tx.endUser.update({
        where: { id },
        data: verified
          ? {
              isIdVerified: true,
              verificationMethod: "ADMIN_MANUAL",
              verifiedAt: new Date(),
              verificationRevokedAt: null,
            }
          : // FAY-15: the user cannot undo this by verifying with Fayda.
            {
              isIdVerified: false,
              verificationMethod: "NONE",
              verifiedAt: null,
              verificationRevokedAt: new Date(),
            },
        select: {
          id: true,
          fullName: true,
          email: true,
          isIdVerified: true,
          verificationMethod: true,
        },
      });
      await recordAdminChange(tx, req, admin.id, {
        action: verified ? "USER_VERIFY" : "USER_UNVERIFY",
        targetType: "USER",
        targetId: id,
        before,
        after: {
          isIdVerified: updated.isIdVerified,
          verificationMethod: updated.verificationMethod,
          reason,
        },
      });
      return updated;
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json({ user }, { status: 200 });
  } catch (error: any) {
    const denied = guardErrorResponse(error);
    if (denied) return denied;
    logger.error({ err: error }, "PATCH /api/admin/users/[id]/verify error");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
