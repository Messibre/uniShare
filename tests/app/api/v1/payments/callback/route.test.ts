import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/payment-utils", () => ({
  finalizePayment: vi.fn(),
}));

import { finalizePayment } from "@/lib/payment-utils";
import { GET } from "@/app/api/v1/payments/callback/route";
import { makeRequest } from "@/tests/test/helpers";
import { signAccessToken } from "@/lib/auth";

const mockedFinalize = vi.mocked(finalizePayment);
const TX = "ush_0123456789abcdef0123456789abcdef";
// The renter comes back from Chapa still signed in, unless a test says otherwise.
const cookies = { accessToken: signAccessToken("renter_1", "STUDENT") };

function location(res: Response) {
  return res.headers.get("location");
}

describe("GET /api/payments/callback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("redirects to the dashboard when tx_ref is missing", async () => {
    const res = await GET(makeRequest("/api/payments/callback", { cookies }));
    expect(res.status).toBe(302);
    expect(location(res)).toBe("/dashboard");
    expect(mockedFinalize).not.toHaveBeenCalled();
  });

  it.each(["tx_1", "ush_short", "ush_" + "g".repeat(32), "../admin", "rental_x"])(
    "ignores a tx_ref that UniShare never issues (%s)",
    async (txRef) => {
      const res = await GET(
        makeRequest("/api/payments/callback", { cookies, searchParams: { tx_ref: txRef } }),
      );
      expect(location(res)).toBe("/dashboard");
      expect(mockedFinalize).not.toHaveBeenCalled();
    },
  );

  it("sends the renter to a refund message when the booking was no longer available", async () => {
    mockedFinalize.mockResolvedValue({ state: "needs_refund", rentalId: "r1" });
    const res = await GET(
      makeRequest("/api/payments/callback", { cookies, searchParams: { tx_ref: TX } }),
    );
    expect(location(res)).toBe("/rentals/r1?payment=refund");
  });

  it("still finishes a checkout started with the old reference format", async () => {
    mockedFinalize.mockResolvedValue({ state: "success", rentalId: "r1" });
    await GET(
      makeRequest("/api/payments/callback", {
        cookies,
        searchParams: { tx_ref: "rental_cmabc123xyz_1765612345678" },
      }),
    );
    expect(mockedFinalize).toHaveBeenCalledWith("rental_cmabc123xyz_1765612345678");
  });

  it("redirects to the dashboard when the payment is unknown", async () => {
    mockedFinalize.mockResolvedValue({ state: "not_found" });
    const res = await GET(
      makeRequest("/api/payments/callback", {
        cookies,
        searchParams: { tx_ref: "ush_ffffffffffffffffffffffffffffffff" },
      }),
    );
    expect(location(res)).toBe("/dashboard");
  });

  it("redirects to the rental page with payment=success after a verified payment", async () => {
    mockedFinalize.mockResolvedValue({ state: "success", rentalId: "rental_1" });
    const res = await GET(
      makeRequest("/api/payments/callback", {
        cookies,
        searchParams: { tx_ref: TX, status: "success" },
      }),
    );
    expect(mockedFinalize).toHaveBeenCalledWith(TX);
    expect(location(res)).toBe("/rentals/rental_1?payment=success");
  });

  it("accepts the alternative trx_ref query parameter", async () => {
    mockedFinalize.mockResolvedValue({ state: "success", rentalId: "rental_1" });
    await GET(
      makeRequest("/api/payments/callback", {
        cookies,
        searchParams: { trx_ref: TX },
      }),
    );
    expect(mockedFinalize).toHaveBeenCalledWith(TX);
  });

  it("reports failed when Chapa says the checkout was cancelled and nothing was paid", async () => {
    mockedFinalize.mockResolvedValue({ state: "pending", rentalId: "rental_1" });
    const res = await GET(
      makeRequest("/api/payments/callback", {
        cookies,
        searchParams: { tx_ref: TX, status: "cancelled" },
      }),
    );
    expect(location(res)).toBe("/rentals/rental_1?payment=failed");
  });

  it("reports pending while the payment is still being confirmed", async () => {
    mockedFinalize.mockResolvedValue({ state: "pending", rentalId: "rental_1" });
    const res = await GET(
      makeRequest("/api/payments/callback", {
        cookies,
        searchParams: { tx_ref: TX },
      }),
    );
    expect(location(res)).toBe("/rentals/rental_1?payment=pending");
  });

  it.each([
    ["no session cookie", {}],
    ["an expired or forged session", { accessToken: "not-a-valid-jwt" }],
  ])(
    "keeps the payment result through sign-in when the renter comes back with %s",
    async (_case, sessionCookies) => {
      mockedFinalize.mockResolvedValue({ state: "success", rentalId: "rental_1" });
      const res = await GET(
        makeRequest("/api/payments/callback", {
          cookies: sessionCookies,
          searchParams: { tx_ref: TX },
        }),
      );
      // The payment is still finalized: it does not depend on the session.
      expect(mockedFinalize).toHaveBeenCalledWith(TX);
      const target = new URL(location(res)!, "http://localhost");
      expect(target.pathname).toBe("/login");
      expect(target.searchParams.get("expired")).toBe("1");
      expect(target.searchParams.get("redirect")).toBe("/rentals/rental_1?payment=success");
    },
  );

  it("falls back to a pending dashboard redirect when verification throws", async () => {
    mockedFinalize.mockRejectedValue(new Error("chapa down"));
    const res = await GET(
      makeRequest("/api/payments/callback", {
        cookies,
        searchParams: { tx_ref: TX },
      }),
    );
    expect(location(res)).toBe("/dashboard?payment=pending");
  });
});
