import { describe, it, expect, vi } from "vitest";
import prismaMock from "@/tests/lib/__mocks__/prisma";

vi.mock("@/lib/prisma", () => ({
  default: prismaMock,
}));
vi.mock("@/lib/chapa", () => ({
  verifyChapaPayment: vi.fn(),
  isPaymentValid: vi.fn(),
  verifyWebhookSignature: vi.fn(() => true),
}));
vi.mock("@/lib/payment-utils", () => ({
  markPaymentSuccessful: vi.fn(),
}));
vi.mock("@/lib/email", () => ({
  sendPaymentConfirmationEmail: vi.fn(),
  sendPaymentFailedEmail: vi.fn(),
}));

import prisma from "@/lib/prisma";
import { verifyChapaPayment, isPaymentValid } from "@/lib/chapa";
import { markPaymentSuccessful } from "@/lib/payment-utils";
import {
  sendPaymentConfirmationEmail,
  sendPaymentFailedEmail,
} from "@/lib/email";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/v1/payments/webhook/route";
import { makeRequest } from "@/tests/test/helpers";

const mockedPaymentFindUnique = vi.mocked(prisma.payment.findUnique);
const mockedVerify = vi.mocked(verifyChapaPayment);
const mockedIsValid = vi.mocked(isPaymentValid);
const mockedHandleSuccess = vi.mocked(markPaymentSuccessful);
const mockedSendEmail = vi.mocked(sendPaymentConfirmationEmail);

const foundPayment = {
  id: "pay_1",
  txRef: "tx_1",
  amount: 300,
  status: "PENDING",
  rental: {
    id: "rental_1",
    item: { name: "Camera" },
    renter: { email: "a@b.com" },
  },
};

describe("POST /api/payments/webhook", () => {
  it("acknowledges (200) and ignores events that aren't charge.success / status success", async () => {
    mockedPaymentFindUnique.mockResolvedValue({
      id: "pay_1",
      status: "PENDING",
    } as any);

    const res = await POST(
      makeRequest("/api/payments/webhook", {
        method: "POST",
        body: { event: "charge.failed", status: "failed", tx_ref: "tx_1" },
      }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("ok");
  });

  it("returns 404 when no matching payment is found for tx_ref", async () => {
    mockedPaymentFindUnique.mockResolvedValue(null);
    const res = await POST(
      makeRequest("/api/payments/webhook", {
        method: "POST",
        body: {
          event: "charge.success",
          status: "success",
          tx_ref: "tx_missing",
        },
      }),
    );
    expect(res.status).toBe(404);
  });

  it("is idempotent: returns 200 'Already processed' without re-verifying if payment is already SUCCESS", async () => {
    mockedPaymentFindUnique.mockResolvedValue({
      ...foundPayment,
      status: "SUCCESS",
    } as any);
    const res = await POST(
      makeRequest("/api/payments/webhook", {
        method: "POST",
        body: { event: "charge.success", status: "success", tx_ref: "tx_1" },
      }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.message).toBe("Already processed");
    expect(mockedVerify).not.toHaveBeenCalled();
  });

  it("returns 503 when Chapa cannot confirm the payment yet, so the webhook is retried", async () => {
    mockedPaymentFindUnique.mockResolvedValue(foundPayment as any);
    mockedVerify.mockResolvedValue(null);
    const res = await POST(
      makeRequest("/api/payments/webhook", {
        method: "POST",
        body: { event: "charge.success", status: "success", tx_ref: "tx_1" },
      }),
    );
    expect(res.status).toBe(503);
    expect(mockedHandleSuccess).not.toHaveBeenCalled();
  });

  it("returns 400 when the verified amount/currency mismatches the stored payment", async () => {
    mockedPaymentFindUnique.mockResolvedValue(foundPayment as any);
    mockedVerify.mockResolvedValue({
      status: "success",
      amount: "999.00",
      currency: "ETB",
      tx_ref: "tx_1",
    });
    mockedIsValid.mockReturnValue(false);
    const res = await POST(
      makeRequest("/api/payments/webhook", {
        method: "POST",
        body: { event: "charge.success", status: "success", tx_ref: "tx_1" },
      }),
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("Verification mismatch");
  });

  it("sends no booking confirmation when the payment needs a refund", async () => {
    mockedPaymentFindUnique.mockResolvedValue(foundPayment as any);
    mockedVerify.mockResolvedValue({ status: "success", amount: "300", currency: "ETB", tx_ref: "tx_1" });
    mockedIsValid.mockReturnValue(true);
    mockedHandleSuccess.mockResolvedValue({ claimed: true, needsRefund: true } as any);

    const res = await POST(
      makeRequest("/api/payments/webhook", {
        method: "POST",
        body: { event: "charge.success", status: "success", tx_ref: "tx_1" },
      }),
    );

    expect(res.status).toBe(200);
    expect(mockedSendEmail).not.toHaveBeenCalled();
  });

  it("does not process a payment already flagged for refund again", async () => {
    mockedPaymentFindUnique.mockResolvedValue({ ...foundPayment, status: "NEEDS_REFUND" } as any);
    const res = await POST(
      makeRequest("/api/payments/webhook", {
        method: "POST",
        body: { event: "charge.success", status: "success", tx_ref: "tx_1" },
      }),
    );
    expect(res.status).toBe(200);
    expect(mockedVerify).not.toHaveBeenCalled();
  });

  it("confirms the rental and sends a confirmation email on full success", async () => {
    mockedPaymentFindUnique
      .mockResolvedValueOnce(foundPayment as any)
      .mockResolvedValueOnce({
        ...foundPayment,
        rental: {
          id: "rental_1",
          item: { name: "Camera" },
          renter: { email: "a@b.com", fullName: "Jane" },
          startDate: new Date("2026-09-01"),
          endDate: new Date("2026-09-05"),
        },
      } as any);
    mockedVerify.mockResolvedValue({
      status: "success",
      amount: "300",
      currency: "ETB",
      tx_ref: "tx_1",
    });
    mockedIsValid.mockReturnValue(true);
    mockedHandleSuccess.mockResolvedValue({ claimed: true } as any);

    const res = await POST(
      makeRequest("/api/payments/webhook", {
        method: "POST",
        body: {
          event: "charge.success",
          status: "success",
          tx_ref: "tx_1",
          reference: "chapa_ref_1",
        },
      }),
    );

    expect(res.status).toBe(200);
    expect(mockedHandleSuccess).toHaveBeenCalledWith("tx_1", "chapa_ref_1");
    expect(mockedSendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ email: "a@b.com", itemName: "Camera" }),
    );
  });

  it("uses a fallback reference string when Chapa doesn't send one", async () => {
    mockedPaymentFindUnique
      .mockResolvedValueOnce(foundPayment as any)
      .mockResolvedValueOnce(null); // updatedPayment lookup returns null -> no email sent
    mockedVerify.mockResolvedValue({
      status: "success",
      amount: "300",
      currency: "ETB",
      tx_ref: "tx_1",
    });
    mockedIsValid.mockReturnValue(true);
    mockedHandleSuccess.mockResolvedValue({ claimed: true } as any);

    await POST(
      makeRequest("/api/payments/webhook", {
        method: "POST",
        body: { event: "charge.success", status: "success", tx_ref: "tx_1" },
      }),
    );

    expect(mockedHandleSuccess).toHaveBeenCalledWith("tx_1", "chapa_ref");
    expect(mockedSendEmail).not.toHaveBeenCalled();
  });

  it("does not send an email when the updated payment has no rental/renter", async () => {
    mockedPaymentFindUnique
      .mockResolvedValueOnce(foundPayment as any)
      .mockResolvedValueOnce({ ...foundPayment, rental: null } as any);
    mockedVerify.mockResolvedValue({
      status: "success",
      amount: "300",
      currency: "ETB",
      tx_ref: "tx_1",
    });
    mockedIsValid.mockReturnValue(true);
    mockedHandleSuccess.mockResolvedValue({ claimed: true } as any);

    await POST(
      makeRequest("/api/payments/webhook", {
        method: "POST",
        body: { event: "charge.success", status: "success", tx_ref: "tx_1" },
      }),
    );

    expect(mockedSendEmail).not.toHaveBeenCalled();
  });

  it("returns 500 on an unexpected error so Chapa retries the webhook", async () => {
    mockedPaymentFindUnique.mockRejectedValue(new Error("db exploded"));
    const res = await POST(
      makeRequest("/api/payments/webhook", {
        method: "POST",
        body: { event: "charge.success", status: "success", tx_ref: "tx_1" },
      }),
    );
    expect(res.status).toBe(500);
  });

  it("returns 400 when the body is not valid JSON, since a retry cannot fix it", async () => {
    const res = await POST(
      new NextRequest("http://localhost/api/payments/webhook", {
        method: "POST",
        body: "{not json",
      }),
    );
    expect(res.status).toBe(400);
    expect(mockedPaymentFindUnique).not.toHaveBeenCalled();
  });

  it("marks the payment FAILED and returns 200 even when the failure email cannot be sent", async () => {
    mockedPaymentFindUnique.mockResolvedValue({
      ...foundPayment,
      rental: { ...foundPayment.rental, renter: { email: "a@b.com", fullName: "A" } },
    } as any);
    vi.mocked(prisma.payment.update).mockResolvedValue({} as any);
    vi.mocked(sendPaymentFailedEmail).mockRejectedValue(new Error("Resend down"));

    const res = await POST(
      makeRequest("/api/payments/webhook", {
        method: "POST",
        body: { event: "charge.failed", status: "failed", tx_ref: "tx_1" },
      }),
    );

    expect(res.status).toBe(200);
    expect(prisma.payment.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "FAILED" }) }),
    );
  });
});
