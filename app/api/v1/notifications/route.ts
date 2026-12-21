import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { guardErrorResponse, requireAuth } from "@/lib/auth-guard";
import { pageQuery, parseListParams, toPage } from "@/lib/admin-pagination";
import { logger } from "@/lib/logger";

/** The caller's notifications, newest first, a page at a time, with the unread count. */
export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const { cursor, limit } = parseListParams(new URL(req.url), ["createdAt"], "createdAt");

    const [rows, unread] = await Promise.all([
      prisma.notification.findMany({
        where: { userId: user.id },
        select: {
          id: true,
          type: true,
          rentalId: true,
          readAt: true,
          createdAt: true,
          rental: { select: { item: { select: { name: true } } } },
        },
        ...pageQuery({ sortField: "createdAt", sortDir: "desc", cursor, limit }),
      }),
      prisma.notification.count({ where: { userId: user.id, readAt: null } }),
    ]);

    const { page, nextCursor } = toPage(rows, limit);
    const notifications = page.map(({ rental, ...n }) => ({
      ...n,
      itemName: rental?.item.name ?? null,
    }));
    return NextResponse.json({ notifications, nextCursor, unread });
  } catch (error) {
    const denied = guardErrorResponse(error);
    if (denied) return denied;
    logger.error({ err: error }, "GET /api/v1/notifications error");
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
