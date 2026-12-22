import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import type { Prisma } from "@/lib/generated/prisma";
import { guardErrorResponse, requireAdmin } from "@/lib/auth-guard";
import { logger } from "@/lib/logger";
import { verificationStatus } from "@/lib/verification";
import { pageQuery, parseListParams, toPage } from "@/lib/admin-pagination";

const SORT_FIELDS = ["createdAt", "fullName", "email"] as const;

export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);

    const url = new URL(req.url);
    const params = parseListParams(url, SORT_FIELDS, "createdAt");
    const isVerified = url.searchParams.get("isVerified");
    const role = url.searchParams.get("role");

    // Deleted accounts are anonymized and must not be verified or acted on.
    const where: Prisma.EndUserWhereInput = { deletedAt: null };
    if (params.search) {
      where.OR = [
        { fullName: { contains: params.search, mode: "insensitive" } },
        { email: { contains: params.search, mode: "insensitive" } },
      ];
    }
    if (isVerified === "true") where.isIdVerified = true;
    if (isVerified === "false") where.isIdVerified = false;
    if (role === "STUDENT" || role === "ADMIN") where.role = role;

    const rows = await prisma.endUser.findMany({
      where,
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        isIdVerified: true,
        verificationMethod: true,
        verifiedAt: true,
        verificationRevokedAt: true,
        identityVerification: { select: { environment: true } },
        createdAt: true,
        _count: {
          select: {
            // What a visitor could still reach, not old or removed listings.
            items: { where: { listingStatus: { in: ["PUBLISHED", "PAUSED"] } } },
            rentalsAsRenter: { where: { deletedAt: null } },
            rentalsAsOwner: { where: { deletedAt: null } },
          },
        },
      },
      ...pageQuery(params),
    });
    const { page, nextCursor } = toPage(rows, params.limit);
    const users = page.map(
      ({ verificationMethod, verifiedAt, verificationRevokedAt, identityVerification, ...user }) => {
        const { label, method, revoked } = verificationStatus({
          isIdVerified: user.isIdVerified,
          verificationMethod,
          verifiedAt,
          verificationRevokedAt,
          identityVerification,
        });
        return { ...user, verification: { label, method, revoked } };
      },
    );

    return NextResponse.json({ users, nextCursor }, { status: 200 });
  } catch (error) {
    const denied = guardErrorResponse(error);
    if (denied) return denied;
    logger.error({ err: error }, "GET /api/admin/users error");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
