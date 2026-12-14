import { NextRequest, NextResponse } from "next/server";
import { verifyAccessToken } from "@/lib/auth";
import prisma from "@/lib/prisma";

export async function getCurrentUser(req: NextRequest) {
  const accessToken = req.cookies.get("accessToken")?.value;

  if (!accessToken) {
    return null;
  }

  try {
    const payload = verifyAccessToken(accessToken);
    const user = await prisma.endUser.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        phone: true,
        isIdVerified: true,
        isDemoAdmin: true,
        createdAt: true,
        deletedAt: true,
      },
    });
    if (!user || user.deletedAt) return null;
    const { deletedAt: _deletedAt, ...activeUser } = user;
    return activeUser;
  } catch (error) {
    return null;
  }
}

export async function requireAuth(req: NextRequest) {
  const user = await getCurrentUser(req);
  if (!user) {
    throw new Error("Unauthorized");
  }
  return user;
}

export const DEMO_READ_ONLY = "Demo mode: read-only";
const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Admins only. A demo admin (a login for visitors) passes for reads but is
 * refused for every other method, so no admin route can forget the check.
 */
export async function requireAdmin(req: NextRequest) {
  const user = await requireAuth(req);
  if (user.role !== "ADMIN") {
    throw new Error("Forbidden – Admin access required");
  }
  if (user.isDemoAdmin && !READ_METHODS.has(req.method)) {
    throw new Error(DEMO_READ_ONLY);
  }
  return user;
}

/** The response for an error thrown by the guards above, or null if it is another error. */
export function guardErrorResponse(error: unknown): NextResponse | null {
  const message = error instanceof Error ? error.message : "";
  if (message === "Unauthorized") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (message === "Forbidden – Admin access required") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (message === DEMO_READ_ONLY) {
    return NextResponse.json({ error: DEMO_READ_ONLY }, { status: 403 });
  }
  return null;
}
