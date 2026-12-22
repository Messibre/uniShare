import { NextRequest, NextResponse } from "next/server";
import { env } from "@/lib/env";
import { getCurrentUser } from "@/lib/auth-guard";
import { logger } from "@/lib/logger";
import {
  ATTEMPT_TTL_SECONDS,
  PKCE_COOKIE,
  PKCE_COOKIE_PATH,
  faydaRateLimit,
  isVerificationRevoked,
  startFaydaVerification,
} from "@/lib/fayda/flow";

function redirect(location: string) {
  return new NextResponse(null, { status: 302, headers: { Location: location } });
}

/** FAY-06: sends the signed-in user to Fayda to verify their identity. */
export async function GET(req: NextRequest) {
  const config = env.fayda;
  if (!config) {
    return NextResponse.json({ error: "Fayda verification is not enabled" }, { status: 404 });
  }

  const user = await getCurrentUser(req);
  if (!user) return redirect(`/login?redirect=${encodeURIComponent("/profile")}`);
  // The shared demo login is read-only.
  if (user.isDemoAdmin) return redirect("/profile?fayda=failed");
  if (await isVerificationRevoked(user.id)) return redirect("/profile?fayda=revoked");
  if (!(await faydaRateLimit(user.id))) return redirect("/profile?fayda=busy");

  try {
    const { url, cookie } = await startFaydaVerification(config, user.id);
    const response = redirect(url);
    response.cookies.set(PKCE_COOKIE, cookie, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      // Lax: sent on Fayda's top-level redirect back to the callback.
      sameSite: "lax",
      path: PKCE_COOKIE_PATH,
      maxAge: ATTEMPT_TTL_SECONDS,
    });
    return response;
  } catch (error) {
    logger.error({ err: error }, "Fayda start failed");
    return redirect("/profile?fayda=failed");
  }
}
