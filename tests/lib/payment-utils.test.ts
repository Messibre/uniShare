import { describe, it, expect, vi, beforeEach } from "vitest";

// The real payment, lifecycle and ledger code runs against an in-memory
// database; only Chapa and email are stubbed.
vi.mock("@/lib/prisma", async () => {
  const { fake } = await import("@/tests/lib/rentals/fake-instance");
  return { default: fake.db };
});
vi.mock("@/lib/chapa", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chapa")>()),
  verifyChapaPayment: vi.fn(),
}));
vi.mock("@/lib/email", () => ({
  sendPaymentConfirmationEmail: vi.fn(),
  sendPaymentRefundOwedEmail: vi.fn(),
}));

import { fake } from "@/tests/lib/rentals/fake-instance";
import { verifyChapaPayment, type VerifyPaymentResponse } from "@/lib/chapa";
import { sendPaymentConfirmationEmail, sendPaymentRefundOwedEmail } from "@/lib/email";
import { finalizePayment } from "@/lib/payment-utils";

const mockedVerify = vi.mocked(verifyChapaPayment);
const mockedConfirmEmail = vi.mocked(sendPaymentConfirmationEmail);
const mockedRefundEmail = vi.mocked(sendPaymentRefundOwedEmail);

const HOUR = 60 * 60 * 1000;

function chapaSays(over: Partial<VerifyPaymentResponse> = {}) {
  mockedVerify.mockResolvedValue({
    status: "success",
    amount: "300.00",
    currency: "ETB",
    tx_ref: "tx_1",
    ...over,
  });
}

function seed({
  rental = {},
  payment = {},
}: { rental?: Record<string, unknown>; payment?: Record<string, unknown> } = {}) {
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
    ...rental,
  });
  fake.state.payments.push({
    id: "pay_1",
    txRef: "tx_1",
    rentalId: "rental_1",
    amount: 300,
    rentAmount: 200,
    depositAmount: 100,
    status: "PENDING",
    metadata: { checkout_url: "https://checkout.chapa.co/abc" },
    createdAt: new Date(),
    ...payment,
  });
}

const rental = () => fake.state.rentals.find((r) => r.id === "rental_1")!;
const payment = (id = "pay_1") => fake.state.payments.find((p) => p.id === id)!;
const ledger = () =>
  fake.state.ledger.map((e) => ({
    type: e.type,
    amount: e.amount,
    party: e.party,
    partyUserId: e.partyUserId,
    paymentId: e.paymentId,
  }));

beforeEach(() => fake.reset());

describe("a verified payment inside the hold", () => {
  it("confirms the rental and records the rent and the deposit apart", async () => {
    seed();
    chapaSays();

    expect(await finalizePayment("tx_1")).toEqual({ state: "success", rentalId: "rental_1" });

    expect(rental().status).toBe("CONFIRMED");
    expect(payment().status).toBe("SUCCESS");
    expect(payment().metadata.checkout_url).toBe("https://checkout.chapa.co/abc");
    expect(ledger()).toEqual([
      { type: "RENT_RECEIVED", amount: 200, party: "BORROWER", partyUserId: "renter_1", paymentId: "pay_1" },
      { type: "DEPOSIT_RECEIVED", amount: 100, party: "BORROWER", partyUserId: "renter_1", paymentId: "pay_1" },
    ]);
    expect(fake.state.logs.map((l) => l.newStatus)).toEqual(["CONFIRMED"]);
  });

  it("records no deposit entry when the item has no deposit", async () => {
    seed({ payment: { amount: 300, rentAmount: 300, depositAmount: 0 } });
    chapaSays();

    await finalizePayment("tx_1");

    expect(ledger().map((e) => e.type)).toEqual(["RENT_RECEIVED"]);
  });

  it("records Chapa's fee as a platform cost when Chapa states it (F4)", async () => {
    seed();
    chapaSays({ charge: "10.50" });

    await finalizePayment("tx_1");

    expect(ledger()).toContainEqual({
      type: "PROCESSOR_FEE",
      amount: 10.5,
      party: "PLATFORM",
      partyUserId: null,
      paymentId: "pay_1",
    });
  });

  it("records no fee when Chapa does not state one", async () => {
    seed();
    chapaSays();

    await finalizePayment("tx_1");

    expect(ledger().map((e) => e.type)).not.toContain("PROCESSOR_FEE");
  });

  it("works the split out from the rental for a payment started before parts were stored", async () => {
    seed({ payment: { rentAmount: null, depositAmount: null } });
    chapaSays();

    await finalizePayment("tx_1");

    expect(ledger().map((e) => [e.type, e.amount])).toEqual([
      ["RENT_RECEIVED", 200],
      ["DEPOSIT_RECEIVED", 100],
    ]);
  });

  it("emails the borrower once", async () => {
    seed();
    chapaSays();

    await finalizePayment("tx_1");

    expect(mockedConfirmEmail).toHaveBeenCalledTimes(1);
    expect(mockedConfirmEmail).toHaveBeenCalledWith(
      expect.objectContaining({ rentalId: "rental_1", itemName: "Camera" }),
    );
  });
});

describe("duplicates and races", () => {
  it("writes nothing more when the same success is processed again", async () => {
    seed();
    chapaSays();

    await finalizePayment("tx_1");
    expect(await finalizePayment("tx_1")).toEqual({ state: "success", rentalId: "rental_1" });

    expect(fake.state.ledger).toHaveLength(2);
    expect(fake.state.logs).toHaveLength(1);
    expect(mockedConfirmEmail).toHaveBeenCalledTimes(1);
  });

  it("confirms once when the webhook and the browser callback arrive together", async () => {
    seed();
    chapaSays({ charge: "10.50" });

    const results = await Promise.all([finalizePayment("tx_1"), finalizePayment("tx_1")]);

    expect(results).toEqual([
      { state: "success", rentalId: "rental_1" },
      { state: "success", rentalId: "rental_1" },
    ]);
    expect(rental().status).toBe("CONFIRMED");
    expect(ledger().map((e) => e.type).sort()).toEqual([
      "DEPOSIT_RECEIVED",
      "PROCESSOR_FEE",
      "RENT_RECEIVED",
    ]);
    expect(fake.state.logs).toHaveLength(1);
    expect(mockedConfirmEmail).toHaveBeenCalledTimes(1);
  });
});

describe("outcomes that take no money", () => {
  it("stays pending and writes nothing when Chapa cannot be reached", async () => {
    seed();
    mockedVerify.mockResolvedValue(null);

    expect(await finalizePayment("tx_1")).toEqual({ state: "pending", rentalId: "rental_1" });
    expect(payment().status).toBe("PENDING");
    expect(fake.state.ledger).toHaveLength(0);
  });

  it("marks the payment FAILED when Chapa says it failed", async () => {
    seed();
    chapaSays({ status: "failed" });

    expect(await finalizePayment("tx_1")).toEqual({ state: "failed", rentalId: "rental_1" });
    expect(payment().status).toBe("FAILED");
    expect(rental().status).toBe("AWAITING_PAYMENT");
    expect(fake.state.ledger).toHaveLength(0);
  });

  it("answers not_found for a reference we never issued", async () => {
    expect(await finalizePayment("tx_unknown")).toEqual({ state: "not_found" });
  });
});

describe("money that arrives when the booking can no longer use it", () => {
  const refundOwed = { type: "REFUND_OWED", amount: 300, party: "BORROWER", partyUserId: "renter_1", paymentId: "pay_1" };

  it("books nothing and owes a full refund when the hold ran out before the payment", async () => {
    seed({ rental: { holdExpiresAt: new Date(Date.now() - 60_000) } });
    chapaSays();

    expect(await finalizePayment("tx_1")).toEqual({ state: "needs_refund", rentalId: "rental_1" });

    expect(rental().status).toBe("AWAITING_PAYMENT");
    expect(fake.state.items[0].status).toBe("AVAILABLE");
    expect(payment().status).toBe("NEEDS_REFUND");
    expect(ledger()).toEqual([refundOwed]);
    expect(fake.state.refunds).toEqual([
      expect.objectContaining({ rentalId: "rental_1", paymentId: "pay_1", amount: 300, reason: "LATE_PAYMENT", status: "OWED" }),
    ]);
    expect(mockedConfirmEmail).not.toHaveBeenCalled();
  });

  it.each(["CANCELLED", "EXPIRED", "WITHDRAWN"])(
    "books nothing and owes a full refund when the rental is already %s",
    async (status) => {
      seed({ rental: { status } });
      chapaSays();

      expect(await finalizePayment("tx_1")).toEqual({ state: "needs_refund", rentalId: "rental_1" });

      expect(rental().status).toBe(status);
      expect(payment().status).toBe("NEEDS_REFUND");
      expect(ledger()).toEqual([refundOwed]);
    },
  );

  it("still records Chapa's fee on a payment it must refund", async () => {
    seed({ rental: { status: "CANCELLED" } });
    chapaSays({ charge: "10.50" });

    await finalizePayment("tx_1");

    expect(ledger().map((e) => e.type).sort()).toEqual(["PROCESSOR_FEE", "REFUND_OWED"]);
  });

  it("owes a refund for the second of two payments for the same rental", async () => {
    seed();
    fake.state.payments.push({ ...payment(), id: "pay_2", txRef: "tx_2", metadata: null });
    chapaSays();

    expect(await finalizePayment("tx_1")).toEqual({ state: "success", rentalId: "rental_1" });
    expect(await finalizePayment("tx_2")).toEqual({ state: "needs_refund", rentalId: "rental_1" });

    expect(payment("pay_1").status).toBe("SUCCESS");
    expect(payment("pay_2").status).toBe("NEEDS_REFUND");
    expect(ledger()).toEqual([
      expect.objectContaining({ type: "RENT_RECEIVED", paymentId: "pay_1" }),
      expect.objectContaining({ type: "DEPOSIT_RECEIVED", paymentId: "pay_1" }),
      { ...refundOwed, paymentId: "pay_2" },
    ]);
    expect(fake.state.refunds).toEqual([expect.objectContaining({ paymentId: "pay_2", reason: "LATE_PAYMENT" })]);
    expect(mockedConfirmEmail).toHaveBeenCalledTimes(1);
  });

  it("answers needs_refund again without asking Chapa once the payment is flagged", async () => {
    seed({ payment: { status: "NEEDS_REFUND" } });

    expect(await finalizePayment("tx_1")).toEqual({ state: "needs_refund", rentalId: "rental_1" });
    expect(mockedVerify).not.toHaveBeenCalled();
  });
});

describe("a success for an amount we did not charge", () => {
  it.each<[string, Partial<VerifyPaymentResponse>, number]>([
    ["a different amount", { amount: "250.00" }, 250],
    ["a different currency", { currency: "USD" }, 300],
  ])("never confirms on %s and flags the payment for an admin", async (_label, over, owed) => {
    seed();
    chapaSays(over);

    expect(await finalizePayment("tx_1")).toEqual({ state: "needs_refund", rentalId: "rental_1" });

    expect(rental().status).toBe("AWAITING_PAYMENT");
    expect(payment().status).toBe("NEEDS_REFUND");
    expect(payment().metadata).toMatchObject({
      checkout_url: "https://checkout.chapa.co/abc",
      review_reason: "amount_mismatch",
      verified_amount: over.amount ?? "300.00",
      verified_currency: over.currency ?? "ETB",
    });
    // Chapa's figure is not trusted enough to book what is owed: the refund
    // is queued for an admin to check, and booked when it is sent.
    expect(fake.state.ledger).toHaveLength(0);
    expect(fake.state.refunds).toEqual([
      expect.objectContaining({ paymentId: "pay_1", amount: owed, reason: "AMOUNT_MISMATCH", status: "OWED" }),
    ]);
    expect(mockedConfirmEmail).not.toHaveBeenCalled();
  });
});

describe("payment email (N1)", () => {
  it("sends the rent and deposit with the confirmation", async () => {
    seed();
    chapaSays();

    await finalizePayment("tx_1");

    expect(mockedConfirmEmail).toHaveBeenCalledWith(
      expect.objectContaining({ email: "renter@example.com", amount: 300, rent: 200, deposit: 100 }),
    );
  });

  it("keeps the booking and the ledger when the email cannot be sent", async () => {
    seed();
    chapaSays();
    mockedConfirmEmail.mockRejectedValueOnce(new Error("Resend down"));

    expect(await finalizePayment("tx_1")).toEqual({ state: "success", rentalId: "rental_1" });

    expect(rental().status).toBe("CONFIRMED");
    expect(payment().status).toBe("SUCCESS");
    expect(fake.state.ledger).toHaveLength(2);
  });

  it("tells the borrower once that a late payment is owed back", async () => {
    seed({ rental: { status: "EXPIRED" } });
    chapaSays();

    await finalizePayment("tx_1");
    await finalizePayment("tx_1");

    expect(mockedRefundEmail).toHaveBeenCalledTimes(1);
    expect(mockedRefundEmail).toHaveBeenCalledWith(
      expect.objectContaining({ email: "renter@example.com", rentalId: "rental_1", itemName: "Camera", amount: 300 }),
    );
    expect(mockedConfirmEmail).not.toHaveBeenCalled();
  });

  it("keeps the refund owed when that email cannot be sent", async () => {
    seed({ rental: { status: "EXPIRED" } });
    chapaSays();
    mockedRefundEmail.mockRejectedValueOnce(new Error("Resend down"));

    expect(await finalizePayment("tx_1")).toEqual({ state: "needs_refund", rentalId: "rental_1" });
    expect(payment().status).toBe("NEEDS_REFUND");
    expect(ledger().map((e) => e.type)).toEqual(["REFUND_OWED"]);
  });
});
