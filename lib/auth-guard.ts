import { NextRequest, NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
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

export const DEMO_READ_ONLY = "Demo mode: read-only";
/** Thrown when a change would leave the site with no admin who can write. */
export const LAST_ADMIN = "The last admin account cannot be deleted";
const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * The writes the demo login may still make. Each changes only what the demo
 * login itself sees, never the platform, so visitors cannot affect each other
 * beyond it. A route opts in by naming its entry; a test keeps the list of
 * routes that do to POST /notifications/read.
 */
export type DemoWrite = "markOwnNotificationsRead";

/**
 * Any signed-in user. The demo login (shared with visitors) may read but is
 * refused every write, here, so no route can forget the check: otherwise a
 * visitor could change its password or delete it and lock everyone out. The
 * only exceptions are the DemoWrite entries.
 */
export async function requireAuth(
  req: NextRequest,
  { demoWrite }: { demoWrite?: DemoWrite } = {},
) {
  const user = await getCurrentUser(req);
  if (!user) {
    throw new Error("Unauthorized");
  }
  if (user.isDemoAdmin && !READ_METHODS.has(req.method) && !demoWrite) {
    throw new Error(DEMO_READ_ONLY);
  }
  return user;
}

/** Admins only. Writes by the demo admin are refused in requireAuth. */
export async function requireAdmin(req: NextRequest) {
  const user = await requireAuth(req);
  if (user.role !== "ADMIN") {
    throw new Error("Forbidden – Admin access required");
  }
  return user;
}

/**
 * The response for an error thrown by the guards above, or null if it is
 * another error. Next's own control-flow errors are rethrown first: during
 * `next build` a route that reads request.cookies throws one so Next knows
 * the route is dynamic, and a catch block that logs it turns it into noise
 * and a 500. Call this at the top of every route's catch block.
 */
export function guardErrorResponse(error: unknown): NextResponse | null {
  unstable_rethrow(error);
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
  if (message === LAST_ADMIN) {
    return NextResponse.json({ error: LAST_ADMIN }, { status: 409 });
  }
  return null;
}
