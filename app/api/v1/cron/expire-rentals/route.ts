import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { expireDueRentals } from "@/lib/rental-expiry";
import { escalateSilentReturns, markOverdueRentals } from "@/lib/rentals/deadlines";
import { settleReadyRentals } from "@/lib/settlement/settle";
import { notifyExpiringHolds } from "@/lib/notifications";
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
    const now = new Date();
    const expired = await expireDueRentals();
    const overdue = await markOverdueRentals();
    const escalated = await escalateSilentReturns();
    // Rentals whose outcome is decided but whose settlement did not run.
    const completed = await settleReadyRentals();
    const reminded = await notifyExpiringHolds({ now });
    logger.info(
      { type: "rental_deadlines", expired, overdue, escalated, completed, reminded },
      "Expired requests and holds, marked overdue rentals, sent silent returns to admins, completed settled rentals, reminded expiring holds",
    );
    return NextResponse.json({ expired, overdue, escalated, completed, reminded }, { status: 200 });
  } catch (error) {
    logger.error({ err: error }, "GET /api/v1/cron/expire-rentals error");
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
