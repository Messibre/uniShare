import { describe, it, expect, vi, beforeEach } from "vitest";

// Both entry points Chapa reaches (the signed webhook and the browser
// callback) against the real payment, lifecycle and ledger code on an
// in-memory database.
vi.mock("@/lib/prisma", async () => {
  const { fake } = await import("@/tests/lib/rentals/fake-instance");
  return { default: fake.db };
});
vi.mock("@/lib/chapa", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chapa")>()),
  verifyChapaPayment: vi.fn(),
  verifyWebhookSignature: vi.fn(() => true),
}));
vi.mock("@/lib/email", () => ({
  sendPaymentConfirmationEmail: vi.fn(),
  sendPaymentRefundOwedEmail: vi.fn(),
  sendPaymentFailedEmail: vi.fn(),
}));

import { fake } from "@/tests/lib/rentals/fake-instance";
import { verifyChapaPayment } from "@/lib/chapa";
import { sendPaymentConfirmationEmail } from "@/lib/email";
import { POST as webhook } from "@/app/api/v1/payments/webhook/route";
import { GET as callback } from "@/app/api/v1/payments/callback/route";
import { makeRequest } from "@/tests/test/helpers";

const TX = `ush_${"a".repeat(32)}`;
const HOUR = 60 * 60 * 1000;

beforeEach(() => {
  fake.reset();
  fake.state.users.push({ id: "renter_1", email: "renter@example.com", fullName: "Abebe Kebede" });
  fake.state.items.push({ id: "item_1", status: "AVAILABLE", name: "Camera", pricePerDay: 100, deposit: 100 });
  fake.state.rentals.push({
    id: "rental_1",
    itemId: "item_1",
    renterId: "renter_1",
    ownerId: "owner_1",
    status: "AWAITING_PAYMENT",
    startDate: new Date(Date.now() + 48 * HOUR),
    endDate: new Date(Date.now() + 96 * HOUR),
    totalPrice: 300,
    holdExpiresAt: new Date(Date.now() + 5 * HOUR),
    createdAt: new Date(Date.now() - HOUR),
    returnedAt: null,
    deletedAt: null,
  });
  fake.state.payments.push({
    id: "pay_1",
    txRef: TX,
    rentalId: "rental_1",
    amount: 300,
    rentAmount: 200,
    depositAmount: 100,
    status: "PENDING",
    metadata: null,
    createdAt: new Date(),
  });
  vi.mocked(verifyChapaPayment).mockResolvedValue({
    status: "success",
    amount: "300.00",
    currency: "ETB",
    tx_ref: TX,
  });
});

const postWebhook = () =>
  webhook(
    makeRequest("/api/v1/payments/webhook", {
      method: "POST",
      body: { event: "charge.success", status: "success", tx_ref: TX },
    }),
  );
const getCallback = () => callback(makeRequest(`/api/v1/payments/callback?tx_ref=${TX}&status=success`));

describe("Chapa reaching us more than once for one payment", () => {
  it("confirms once when the webhook and the callback race", async () => {
    const [hook, back] = await Promise.all([postWebhook(), getCallback()]);

    expect(hook.status).toBe(200);
    expect(decodeURIComponent(back.headers.get("location")!)).toContain("/rentals/rental_1?payment=success");
    expect(fake.state.rentals[0].status).toBe("CONFIRMED");
    expect(fake.state.ledger.map((e) => e.type).sort()).toEqual(["DEPOSIT_RECEIVED", "RENT_RECEIVED"]);
    expect(fake.state.logs).toHaveLength(1);
    expect(sendPaymentConfirmationEmail).toHaveBeenCalledTimes(1);
  });

  it("writes nothing more when the same webhook is delivered three times", async () => {
    for (let i = 0; i < 3; i++) expect((await postWebhook()).status).toBe(200);

    expect(fake.state.ledger).toHaveLength(2);
    expect(fake.state.logs).toHaveLength(1);
    expect(sendPaymentConfirmationEmail).toHaveBeenCalledTimes(1);
  });
});
