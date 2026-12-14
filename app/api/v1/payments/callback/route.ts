import { NextRequest, NextResponse } from "next/server";
import { finalizePayment } from "@/lib/payment-utils";
import { logger } from "@/lib/logger";
import { isTxRef } from "@/lib/payment-ref";
import { verifyAccessToken } from "@/lib/auth";

function isSignedIn(req: NextRequest) {
  const token = req.cookies.get("accessToken")?.value;
  if (!token) return false;
  try {
    verifyAccessToken(token);
    return true;
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest) {
  // The 15-minute session can run out while the renter is on Chapa. The
  // proxy's login redirect keeps only the path, which would drop ?payment=,
  // so send them to sign in with the whole destination.
  const signedIn = isSignedIn(req);
  const redirectTo = (path: string) =>
    // Relative Location so the browser resolves it against the host it is
    // actually on, regardless of how APP_BASE_URL is configured.
    new NextResponse(null, {
      status: 302,
      headers: {
        Location: signedIn
          ? path
          : `/login?expired=1&redirect=${encodeURIComponent(path)}`,
      },
    });

  const params = req.nextUrl.searchParams;
  const txRef = params.get("tx_ref") || params.get("trx_ref");
  const status = params.get("status");

  // The callback changes data on a GET, so only references we issue get past.
  if (!txRef || !isTxRef(txRef)) {
    return redirectTo("/dashboard");
  }

  try {
    const result = await finalizePayment(txRef);

    if (result.state === "not_found") {
      return redirectTo("/dashboard");
    }

    const target = result.rentalId ? `/rentals/${result.rentalId}` : "/dashboard";
    const outcome =
      result.state === "needs_refund"
        ? "refund"
        : result.state === "pending" && (status === "failed" || status === "cancelled")
          ? "failed"
          : result.state;

    return redirectTo(`${target}?payment=${outcome}`);
  } catch (error) {
    logger.error({ err: error, txRef }, "Payment callback error");
    return redirectTo("/dashboard?payment=pending");
  }
}
