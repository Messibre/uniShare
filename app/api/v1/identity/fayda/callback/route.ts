import { NextRequest, NextResponse } from "next/server";
import { env } from "@/lib/env";
import { getCurrentUser } from "@/lib/auth-guard";
import { logger } from "@/lib/logger";
import {
  PKCE_COOKIE,
  PKCE_COOKIE_PATH,
  completeFaydaVerification,
  faydaRateLimit,
  type CallbackOutcome,
} from "@/lib/fayda/flow";

function redirect(location: string) {
  const response = new NextResponse(null, { status: 302, headers: { Location: location } });
  // Single use, whatever the outcome.
  response.cookies.set(PKCE_COOKIE, "", { path: PKCE_COOKIE_PATH, maxAge: 0 });
  return response;
}

/** FAY-06: Fayda sends the user back here with a code, or with an error. */
export async function GET(req: NextRequest) {
  const config = env.fayda;
  if (!config) {
    return NextResponse.json({ error: "Fayda verification is not enabled" }, { status: 404 });
  }

  // The 15-minute session can run out while the user is on Fayda. The code
  // cannot be tied to a user then, so they start again after signing in.
  const user = await getCurrentUser(req);
  if (!user) {
    return redirect(`/login?expired=1&redirect=${encodeURIComponent("/profile?fayda=failed")}`);
  }
  if (!(await faydaRateLimit(user.id))) return redirect("/profile?fayda=busy");

  const params = req.nextUrl.searchParams;
  let outcome: CallbackOutcome;
  try {
    outcome = await completeFaydaVerification(
      config,
      user.id,
      { code: params.get("code"), state: params.get("state"), error: params.get("error") },
      req.cookies.get(PKCE_COOKIE)?.value,
    );
  } catch (error) {
    logger.error({ err: error }, "Fayda callback failed");
    outcome = "failed";
  }
  return redirect(`/profile?fayda=${outcome}`);
}
