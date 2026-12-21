import { describe, it, expect, vi } from "vitest";
import prismaMock from "@/tests/lib/__mocks__/prisma";

vi.mock("@/lib/prisma", () => ({
  default: prismaMock,
}));
vi.mock("@/lib/chapa", () => ({
  verifyWebhookSignature: vi.fn(() => true),
}));
vi.mock("@/lib/payment-utils", () => ({
  finalizePayment: vi.fn(),
}));
vi.mock("@/lib/email", () => ({
  sendPaymentFailedEmail: vi.fn(),
}));

import prisma from "@/lib/prisma";
import { finalizePayment } from "@/lib/payment-utils";
import {
  sendPaymentFailedEmail,
} from "@/lib/email";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/v1/payments/webhook/route";
import { makeRequest } from "@/tests/test/helpers";

const mockedPaymentFindUnique = vi.mocked(prisma.payment.findUnique);
const mockedFinalize = vi.mocked(finalizePayment);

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

  const success = () =>
    POST(
      makeRequest("/api/payments/webhook", {
        method: "POST",
        body: { event: "charge.success", status: "success", tx_ref: "tx_1", reference: "unverified" },
      }),
    );

  it("settles a success through finalizePayment, which asks Chapa again", async () => {
    mockedPaymentFindUnique.mockResolvedValue(foundPayment as any);
    mockedFinalize.mockResolvedValue({ state: "success", rentalId: "rental_1" });

    const res = await success();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "success" });
    expect(mockedFinalize).toHaveBeenCalledWith("tx_1");
  });

  it("returns 503 when Chapa cannot confirm the payment yet, so the webhook is retried", async () => {
    mockedPaymentFindUnique.mockResolvedValue(foundPayment as any);
    mockedFinalize.mockResolvedValue({ state: "pending", rentalId: "rental_1" });

    expect((await success()).status).toBe(503);
  });

  it.each(["needs_refund", "failed"] as const)(
    "acknowledges a %s outcome with 200, since a retry would change nothing",
    async (state) => {
      mockedPaymentFindUnique.mockResolvedValue(foundPayment as any);
      mockedFinalize.mockResolvedValue({ state, rentalId: "rental_1" });

      const res = await success();

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ status: state });
    },
  );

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
