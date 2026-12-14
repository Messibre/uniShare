import { NextRequest, NextResponse } from "next/server";
import { guardErrorResponse, requireAdmin } from "@/lib/auth-guard";
import prisma from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { anonymizeAccount } from "@/lib/account-deletion";
import { recordAdminChange } from "@/lib/admin-audit";

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;

    const admin = await requireAdmin(req);

    if (admin.id === id) {
      return NextResponse.json(
        { error: "You cannot delete your own account" },
        { status: 400 },
      );
    }

    const user = await prisma.endUser.findUnique({
      where: { id },
      select: { id: true, role: true, deletedAt: true },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (user.role === "ADMIN") {
      return NextResponse.json(
        { error: "Admins cannot delete other admins" },
        { status: 403 },
      );
    }

    if (user.deletedAt !== null) {
      return NextResponse.json(
        { error: "User already deleted" },
        { status: 409 },
      );
    }

    await prisma.$transaction(async (tx) => {
      await anonymizeAccount(tx, id);
      // No name or email here: the deletion exists to remove them.
      await recordAdminChange(tx, req, admin.id, {
        action: "USER_DELETE",
        targetType: "USER",
        targetId: id,
        before: { deletedAt: null },
        after: { deletedAt: new Date().toISOString() },
      });
    });

    return NextResponse.json(
      { message: "User deleted successfully" },
      { status: 200 },
    );
  } catch (error: any) {
    const denied = guardErrorResponse(error);
    if (denied) return denied;
    logger.error({ err: error }, "DELETE /admin/users/[id] error");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
