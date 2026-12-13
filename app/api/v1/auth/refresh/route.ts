import { NextRequest, NextResponse } from "next/server";
import { setAuthCookies } from "@/lib/auth";
import { rotateSession } from "@/lib/refresh-tokens";
import { logger } from "@/lib/logger";

const REFRESH_ERRORS = {
  invalid: "Invalid or expired refresh token",
  revoked: "Refresh token revoked",
  expired: "Refresh token expired",
} as const;

export async function POST(req: NextRequest) {
  try {
    const refreshToken = req.cookies.get("refreshToken")?.value;

    if (!refreshToken) {
      return NextResponse.json(
        { error: "Refresh token not found" },
        { status: 401 },
      );
    }

    const result = await rotateSession(refreshToken);
    if (!result.ok) {
      return NextResponse.json(
        { error: REFRESH_ERRORS[result.reason] },
        { status: 401 },
      );
    }

    const response = NextResponse.json(
      {
        success: true,
        message: "Access token refreshed",
      },
      { status: 200 },
    );
    return setAuthCookies(response, result.accessToken, result.refreshToken);
  } catch (error) {
    logger.error({ err: error }, "Refresh error");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
