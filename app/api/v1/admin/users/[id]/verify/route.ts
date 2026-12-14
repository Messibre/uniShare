import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { guardErrorResponse, requireAdmin } from "@/lib/auth-guard";
import { logger } from "@/lib/logger";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    await requireAdmin(req);

    const body = await req.json();
    const { verified } = body;

    if (typeof verified !== "boolean") {
      return NextResponse.json(
        { error: "verified must be a boolean" },
        { status: 400 },
      );
    }

    const user = await prisma.endUser.update({
      where: { id },
      data: { isIdVerified: verified },
      select: {
        id: true,
        fullName: true,
        email: true,
        isIdVerified: true,
      },
    });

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
