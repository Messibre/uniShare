import { NextRequest, NextResponse } from "next/server";
import { clearAuthCookies } from "@/lib/auth";
import { revokeSession } from "@/lib/refresh-tokens";
import { logger } from "@/lib/logger";

export async function POST(req: NextRequest) {
  try {
    const refreshToken = req.cookies.get("refreshToken")?.value;

    if (refreshToken) {
      await revokeSession(refreshToken);
    }

    const response = NextResponse.json(
      { success: true, message: "Logged out successfully" },
      { status: 200 },
    );

    return clearAuthCookies(response);
  } catch (error) {
    logger.error({ err: error }, "Logout error");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
