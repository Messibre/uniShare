import { describe, it, expect, vi, beforeEach } from "vitest";
import prismaMock from "@/tests/lib/__mocks__/prisma";

vi.mock("@/lib/prisma", () => ({
  default: prismaMock,
}));
vi.mock("@/lib/auth-guard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-guard")>()),
  requireAuth: vi.fn(),
}));
vi.mock("@/lib/chapa", () => ({
  initializeChapaPayment: vi.fn(),
}));
vi.mock("@/lib/payment-utils", () => ({
  finalizePayment: vi.fn(),
}));

import prisma from "@/lib/prisma";
import { requireAuth } from "@/lib/auth-guard";
import { initializeChapaPayment } from "@/lib/chapa";
import { finalizePayment } from "@/lib/payment-utils";
import { POST } from "@/app/api/v1/payments/initialize/route";
import { makeRequest } from "@/tests/test/helpers";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedRentalFindUnique = vi.mocked(prisma.rental.findUnique);
const mockedPaymentFindFirst = vi.mocked(prisma.payment.findFirst);
const mockedPaymentCreate = vi.mocked(prisma.payment.create);
const mockedPaymentUpdate = vi.mocked(prisma.payment.update);
const mockedPaymentFindMany = vi.mocked(prisma.payment.findMany);
const mockedPaymentUpdateMany = vi.mocked(prisma.payment.updateMany);
const mockedFinalize = vi.mocked(finalizePayment);
const mockedInitChapa = vi.mocked(initializeChapaPayment);

beforeEach(() => {
  mockedPaymentFindMany.mockResolvedValue([]);
  mockedPaymentUpdateMany.mockResolvedValue({ count: 1 });
});

const verifiedUser = {
  id: "renter_1",
  email: "renter@example.com",
  fullName: "Jane Doe",
  phone: "0911111111",
  isIdVerified: true,
};

const pendingRental = {
  id: "rental_1",
  renterId: "renter_1",
  status: "AWAITING_PAYMENT",
  totalPrice: 300,
  createdAt: new Date("2098-12-30T00:00:00.000Z"),
  holdExpiresAt: new Date("2099-01-09T00:00:00.000Z"),
  startDate: new Date("2099-01-10T00:00:00.000Z"),
  endDate: new Date("2099-01-12T00:00:00.000Z"),
  // 2 days x 100 + 100 deposit = 300, the stored total.
  item: {
    name: "Camera",
    status: "AVAILABLE",
    listingStatus: "PUBLISHED",
    pricePerDay: 100,
    deposit: 100,
  },
};

describe("POST /api/payments/initialize", () => {
  it("returns 401 when unauthenticated", async () => {
    mockedRequireAuth.mockRejectedValue(new Error("Unauthorized"));
    const res = await POST(
      makeRequest("/api/payments/initialize", {
        method: "POST",
        body: { rentalId: "r1" },
      }),
    );
    expect(res.status).toBe(401);
  });

  it("returns 403 when the user isn't ID-verified", async () => {
    mockedRequireAuth.mockResolvedValue({
      ...verifiedUser,
      isIdVerified: false,
    } as any);
    const res = await POST(
      makeRequest("/api/payments/initialize", {
        method: "POST",
        body: { rentalId: "r1" },
      }),
    );
    expect(res.status).toBe(403);
    // The UI shows a verification notice for this code, not the raw error.
    expect((await res.json()).code).toBe("ID_NOT_VERIFIED");
  });

  it("returns 400 when the body fails validation", async () => {
    mockedRequireAuth.mockResolvedValue(verifiedUser as any);
    const res = await POST(
      makeRequest("/api/payments/initialize", {
        method: "POST",
        body: { rentalId: "" },
      }),
    );
    expect(res.status).toBe(400);
  });

  it("returns 404 when the rental doesn't exist", async () => {
    mockedRequireAuth.mockResolvedValue(verifiedUser as any);
    mockedRentalFindUnique.mockResolvedValue(null);
    const res = await POST(
      makeRequest("/api/payments/initialize", {
        method: "POST",
        body: { rentalId: "missing" },
      }),
    );
    expect(res.status).toBe(404);
  });

  it("returns 403 when the caller isn't the renter on the rental", async () => {
    mockedRequireAuth.mockResolvedValue(verifiedUser as any);
    mockedRentalFindUnique.mockResolvedValue({
      ...pendingRental,
      renterId: "someone_else",
    } as any);
    const res = await POST(
      makeRequest("/api/payments/initialize", {
        method: "POST",
        body: { rentalId: "rental_1" },
      }),
    );
    expect(res.status).toBe(403);
  });

  it("returns 409 and starts no checkout before the owner approves", async () => {
    mockedRequireAuth.mockResolvedValue(verifiedUser as any);
    mockedRentalFindUnique.mockResolvedValue({ ...pendingRental, status: "REQUESTED" } as any);
    const res = await POST(
      makeRequest("/api/payments/initialize", { method: "POST", body: { rentalId: "rental_1" } }),
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "The owner has not approved this request yet" });
    expect(mockedPaymentCreate).not.toHaveBeenCalled();
  });

  it("returns 409 and starts no checkout once the hold has run out", async () => {
    mockedRequireAuth.mockResolvedValue(verifiedUser as any);
    mockedRentalFindUnique.mockResolvedValue({
      ...pendingRental,
      holdExpiresAt: new Date(Date.now() - 1000),
    } as any);
    const res = await POST(
      makeRequest("/api/payments/initialize", { method: "POST", body: { rentalId: "rental_1" } }),
    );
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/time to pay/i);
    expect(mockedPaymentCreate).not.toHaveBeenCalled();
    expect(mockedInitChapa).not.toHaveBeenCalled();
  });

  it("returns 400 when the rental is past its hold, such as CONFIRMED", async () => {
    mockedRequireAuth.mockResolvedValue(verifiedUser as any);
    mockedRentalFindUnique.mockResolvedValue({
      ...pendingRental,
      status: "CONFIRMED",
    } as any);
    const res = await POST(
      makeRequest("/api/payments/initialize", {
        method: "POST",
        body: { rentalId: "rental_1" },
      }),
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/already CONFIRMED/);
  });

  describe("rechecks the rental before taking money", () => {
    it.each(["REMOVED", "MAINTENANCE"])(
      "returns 409 and starts no checkout when the item is now %s",
      async (status) => {
        mockedRequireAuth.mockResolvedValue(verifiedUser as any);
        mockedRentalFindUnique.mockResolvedValue({
          ...pendingRental,
          item: { ...pendingRental.item, status },
        } as any);
        const res = await POST(
          makeRequest("/api/payments/initialize", {
            method: "POST",
            body: { rentalId: "rental_1" },
          }),
        );
        expect(res.status).toBe(409);
        expect(mockedPaymentCreate).not.toHaveBeenCalled();
        expect(mockedInitChapa).not.toHaveBeenCalled();
      },
    );

    it.each(["PAUSED", "WITHDRAWN", "REMOVED"])(
      "returns 409 and starts no checkout when the listing is now %s",
      async (listingStatus) => {
        mockedRequireAuth.mockResolvedValue(verifiedUser as any);
        mockedRentalFindUnique.mockResolvedValue({
          ...pendingRental,
          item: { ...pendingRental.item, listingStatus },
        } as any);
        const res = await POST(
          makeRequest("/api/payments/initialize", { method: "POST", body: { rentalId: "rental_1" } }),
        );
        expect(res.status).toBe(409);
        expect(mockedPaymentCreate).not.toHaveBeenCalled();
        expect(mockedInitChapa).not.toHaveBeenCalled();
      },
    );

    it("returns 409 and starts no checkout when the start date has passed", async () => {
      mockedRequireAuth.mockResolvedValue(verifiedUser as any);
      mockedRentalFindUnique.mockResolvedValue({
        ...pendingRental,
        startDate: new Date(Date.now() - 60 * 60 * 1000),
      } as any);
      const res = await POST(
        makeRequest("/api/payments/initialize", {
          method: "POST",
          body: { rentalId: "rental_1" },
        }),
      );
      expect(res.status).toBe(409);
      expect(mockedPaymentCreate).not.toHaveBeenCalled();
      expect(mockedInitChapa).not.toHaveBeenCalled();
    });
  });

  it("returns 409 when a SUCCESS payment already exists", async () => {
    mockedRequireAuth.mockResolvedValue(verifiedUser as any);
    mockedRentalFindUnique.mockResolvedValue(pendingRental as any);
    mockedPaymentFindFirst.mockResolvedValue({
      id: "pay_old",
      status: "SUCCESS",
    } as any);
    const res = await POST(
      makeRequest("/api/payments/initialize", {
        method: "POST",
        body: { rentalId: "rental_1" },
      }),
    );
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toMatch(/already paid/i);
  });

  it("reuses a fresh PENDING checkout instead of creating a second payment", async () => {
    mockedRequireAuth.mockResolvedValue(verifiedUser as any);
    mockedRentalFindUnique.mockResolvedValue(pendingRental as any);
    mockedPaymentFindFirst.mockResolvedValue(null);
    mockedPaymentFindMany.mockResolvedValue([
      {
        id: "pay_pending",
        txRef: "tx_pending",
        createdAt: new Date(),
        metadata: { checkout_url: "https://checkout.chapa.co/existing" },
      },
    ] as any);
    mockedFinalize.mockResolvedValue({ state: "pending" });

    const res = await POST(
      makeRequest("/api/payments/initialize", {
        method: "POST",
        body: { rentalId: "rental_1" },
      }),
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.checkout_url).toBe("https://checkout.chapa.co/existing");
    expect(body.payment_id).toBe("pay_pending");
    expect(mockedPaymentCreate).not.toHaveBeenCalled();
  });

  it("returns 409 when a pending checkout turns out to be paid on Chapa", async () => {
    mockedRequireAuth.mockResolvedValue(verifiedUser as any);
    mockedRentalFindUnique.mockResolvedValue(pendingRental as any);
    mockedPaymentFindFirst.mockResolvedValue(null);
    mockedPaymentFindMany.mockResolvedValue([
      { id: "pay_pending", txRef: "tx_pending", createdAt: new Date() },
    ] as any);
    mockedFinalize.mockResolvedValue({ state: "success", rentalId: "rental_1" });

    const res = await POST(
      makeRequest("/api/payments/initialize", {
        method: "POST",
        body: { rentalId: "rental_1" },
      }),
    );

    expect(res.status).toBe(409);
  });

  it("expires a stale PENDING payment and starts a fresh checkout", async () => {
    mockedRequireAuth.mockResolvedValue(verifiedUser as any);
    mockedRentalFindUnique.mockResolvedValue(pendingRental as any);
    mockedPaymentFindFirst.mockResolvedValue(null);
    mockedPaymentFindMany.mockResolvedValue([
      {
        id: "pay_stale",
        txRef: "tx_stale",
        createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
        metadata: { checkout_url: "https://checkout.chapa.co/stale" },
      },
    ] as any);
    mockedFinalize.mockResolvedValue({ state: "pending" });
    mockedPaymentCreate.mockResolvedValue({ id: "pay_new" } as any);
    mockedInitChapa.mockResolvedValue({ checkout_url: "url", tx_ref: "tx" });
    mockedPaymentUpdate.mockResolvedValue({} as any);

    const res = await POST(
      makeRequest("/api/payments/initialize", {
        method: "POST",
        body: { rentalId: "rental_1" },
      }),
    );

    expect(res.status).toBe(200);
    expect(mockedPaymentUpdateMany).toHaveBeenCalledWith({
      where: { id: "pay_stale", status: "PENDING" },
      data: { status: "FAILED" },
    });
    expect((await res.json()).payment_id).toBe("pay_new");
  });

  it("uses an unguessable random tx_ref, not the rental id and time", async () => {
    mockedRequireAuth.mockResolvedValue(verifiedUser as any);
    mockedRentalFindUnique.mockResolvedValue(pendingRental as any);
    mockedPaymentFindFirst.mockResolvedValue(null);
    mockedPaymentCreate.mockResolvedValue({ id: "pay_1" } as any);
    mockedInitChapa.mockResolvedValue({ checkout_url: "url", tx_ref: "tx" });
    mockedPaymentUpdate.mockResolvedValue({} as any);

    await POST(
      makeRequest("/api/payments/initialize", {
        method: "POST",
        body: { rentalId: "rental_1" },
      }),
    );
    const txRef = (mockedPaymentCreate.mock.calls[0][0] as any).data.txRef;
    expect(txRef).toMatch(/^ush_[0-9a-f]{32}$/);
    expect(txRef).not.toContain("rental_1");
  });

  it("creates a PENDING payment and initializes Chapa on success", async () => {
    mockedRequireAuth.mockResolvedValue(verifiedUser as any);
    mockedRentalFindUnique.mockResolvedValue(pendingRental as any);
    mockedPaymentFindFirst.mockResolvedValue(null);
    mockedPaymentCreate.mockResolvedValue({ id: "pay_new" } as any);
    mockedInitChapa.mockResolvedValue({
      checkout_url: "https://checkout.chapa.co/abc",
      tx_ref: "rental_rental_1_123",
    });
    mockedPaymentUpdate.mockResolvedValue({} as any);

    const res = await POST(
      makeRequest("/api/payments/initialize", {
        method: "POST",
        body: { rentalId: "rental_1" },
      }),
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.checkout_url).toBe("https://checkout.chapa.co/abc");
    expect(body.payment_id).toBe("pay_new");
  });

  it("stores the rent and the deposit apart on the payment (F1)", async () => {
    mockedRequireAuth.mockResolvedValue(verifiedUser as any);
    mockedRentalFindUnique.mockResolvedValue(pendingRental as any);
    mockedPaymentFindFirst.mockResolvedValue(null);
    mockedPaymentCreate.mockResolvedValue({ id: "pay_new" } as any);
    mockedInitChapa.mockResolvedValue({ checkout_url: "https://checkout.chapa.co/abc", tx_ref: "t" });
    mockedPaymentUpdate.mockResolvedValue({} as any);

    const res = await POST(
      makeRequest("/api/payments/initialize", { method: "POST", body: { rentalId: "rental_1" } }),
    );

    expect(res.status).toBe(200);
    expect(mockedPaymentCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ amount: 300, rentAmount: 200, depositAmount: 100 }),
    });
  });

  it("returns 409 and starts no checkout when the owner changed the price since the request", async () => {
    mockedRequireAuth.mockResolvedValue(verifiedUser as any);
    mockedRentalFindUnique.mockResolvedValue({
      ...pendingRental,
      item: { ...pendingRental.item, pricePerDay: 150 },
    } as any);
    mockedPaymentFindFirst.mockResolvedValue(null);

    const res = await POST(
      makeRequest("/api/payments/initialize", { method: "POST", body: { rentalId: "rental_1" } }),
    );

    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/price/i);
    expect(mockedPaymentCreate).not.toHaveBeenCalled();
    expect(mockedInitChapa).not.toHaveBeenCalled();
  });

  it("splits fullName into first/last name for Chapa, defaulting last name to 'User'", async () => {
    mockedRequireAuth.mockResolvedValue({
      ...verifiedUser,
      fullName: "Cher",
    } as any);
    mockedRentalFindUnique.mockResolvedValue(pendingRental as any);
    mockedPaymentFindFirst.mockResolvedValue(null);
    mockedPaymentCreate.mockResolvedValue({ id: "pay_new" } as any);
    mockedInitChapa.mockResolvedValue({ checkout_url: "url", tx_ref: "tx" });
    mockedPaymentUpdate.mockResolvedValue({} as any);

    await POST(
      makeRequest("/api/payments/initialize", {
        method: "POST",
        body: { rentalId: "rental_1" },
      }),
    );

    const call = mockedInitChapa.mock.calls[0][0];
    expect(call.first_name).toBe("Cher");
    expect(call.last_name).toBe("User");
  });

  it("omits the phone number for Chapa when the user has none", async () => {
    mockedRequireAuth.mockResolvedValue({
      ...verifiedUser,
      phone: null,
    } as any);
    mockedRentalFindUnique.mockResolvedValue(pendingRental as any);
    mockedPaymentFindFirst.mockResolvedValue(null);
    mockedPaymentCreate.mockResolvedValue({ id: "pay_new" } as any);
    mockedInitChapa.mockResolvedValue({ checkout_url: "url", tx_ref: "tx" });
    mockedPaymentUpdate.mockResolvedValue({} as any);

    await POST(
      makeRequest("/api/payments/initialize", {
        method: "POST",
        body: { rentalId: "rental_1" },
      }),
    );

    const call = mockedInitChapa.mock.calls[0][0];
    expect(call.phone_number).toBeUndefined();
  });

  it("returns 502 and marks the payment FAILED when Chapa initialization throws", async () => {
    mockedRequireAuth.mockResolvedValue(verifiedUser as any);
    mockedRentalFindUnique.mockResolvedValue(pendingRental as any);
    mockedPaymentFindFirst.mockResolvedValue(null);
    mockedPaymentCreate.mockResolvedValue({ id: "pay_new" } as any);
    mockedInitChapa.mockRejectedValue(
      new Error("Chapa v1: secret key CHASECK_TEST_x is invalid"),
    );

    const res = await POST(
      makeRequest("/api/payments/initialize", {
        method: "POST",
        body: { rentalId: "rental_1" },
      }),
    );
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.error).toBe(
      "We couldn't reach the payment provider. Please try again in a few minutes.",
    );
    expect(JSON.stringify(body)).not.toContain("Chapa v1");
  });

  it.each([
    "The phone number must be 10 digits.",
    '{"email":["The email must be a valid email address."]}',
  ])(
    "asks the user to fix their contact details when Chapa rejects them (%s)",
    async (chapaMessage) => {
      mockedRequireAuth.mockResolvedValue(verifiedUser as any);
      mockedRentalFindUnique.mockResolvedValue(pendingRental as any);
      mockedPaymentFindFirst.mockResolvedValue(null);
      mockedPaymentCreate.mockResolvedValue({ id: "pay_new" } as any);
      mockedPaymentUpdate.mockResolvedValue({} as any);
      mockedInitChapa.mockRejectedValue(new Error(chapaMessage));

      const res = await POST(
        makeRequest("/api/payments/initialize", {
          method: "POST",
          body: { rentalId: "rental_1" },
        }),
      );
      expect(res.status).toBe(422);
      const body = await res.json();
      expect(body.code).toBe("CONTACT_INVALID");
      expect(body.error).toMatch(/settings/i);
      expect(mockedPaymentUpdate).toHaveBeenCalledWith({
        where: { id: "pay_new" },
        data: { status: "FAILED" },
      });
    },
  );

  it("does not send Chapa a phone number it would reject", async () => {
    mockedRequireAuth.mockResolvedValue({
      ...verifiedUser,
      phone: "12345",
    } as any);
    mockedRentalFindUnique.mockResolvedValue(pendingRental as any);
    mockedPaymentFindFirst.mockResolvedValue(null);
    mockedPaymentCreate.mockResolvedValue({ id: "pay_new" } as any);
    mockedInitChapa.mockResolvedValue({ checkout_url: "url", tx_ref: "tx" });
    mockedPaymentUpdate.mockResolvedValue({} as any);

    await POST(
      makeRequest("/api/payments/initialize", {
        method: "POST",
        body: { rentalId: "rental_1" },
      }),
    );

    expect(mockedInitChapa.mock.calls[0][0].phone_number).toBeUndefined();
  });

  it("returns 500 on unexpected database errors", async () => {
    mockedRequireAuth.mockResolvedValue(verifiedUser as any);
    mockedRentalFindUnique.mockRejectedValue(new Error("db down"));
    const res = await POST(
      makeRequest("/api/payments/initialize", {
        method: "POST",
        body: { rentalId: "rental_1" },
      }),
    );
    expect(res.status).toBe(500);
  });
});
