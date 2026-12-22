import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { guardErrorResponse, requireAuth } from "@/lib/auth-guard";
import { logger } from "@/lib/logger";

const markReadSchema = z.union([
  z.object({ ids: z.array(z.string().min(1)).min(1).max(100) }),
  z.object({ all: z.literal(true) }),
]);

/**
 * Marks the given notifications, or all of them, read. Only the caller's own
 * change, so the demo admin may make it too: otherwise their bell never clears.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req, { demoWrite: "markOwnNotificationsRead" });
    const parsed = markReadSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Send ids or all: true" }, { status: 400 });
    }

    const mine = { userId: user.id, readAt: null };
    const { count } = await prisma.notification.updateMany({
      where: "ids" in parsed.data ? { ...mine, id: { in: parsed.data.ids } } : mine,
      data: { readAt: new Date() },
    });
    const unread = await prisma.notification.count({ where: mine });
    return NextResponse.json({ updated: count, unread });
  } catch (error) {
    const denied = guardErrorResponse(error);
    if (denied) return denied;
    logger.error({ err: error }, "POST /api/v1/notifications/read error");
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
