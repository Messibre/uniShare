import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { expireDueRentals } from "@/lib/rental-expiry";
import { escalateSilentReturns, markOverdueRentals } from "@/lib/rentals/deadlines";
import { logger } from "@/lib/logger";

// Vercel Cron sends "Authorization: Bearer <CRON_SECRET>". Without the
// secret configured, nobody gets in.
function isAuthorized(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    // Every rental deadline, despite the route's name (vercel.json calls it).
    const expired = await expireDueRentals();
    const overdue = await markOverdueRentals();
    const escalated = await escalateSilentReturns();
    logger.info(
      { type: "rental_deadlines", expired, overdue, escalated },
      "Expired requests and holds, marked overdue rentals, sent silent returns to admins",
    );
    return NextResponse.json({ expired, overdue, escalated }, { status: 200 });
  } catch (error) {
    logger.error({ err: error }, "GET /api/v1/cron/expire-rentals error");
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
