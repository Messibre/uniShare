import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useInitializePayment } from "@/lib/hooks/usePayments";
import { renderHookWithProviders } from "@/tests/helpers/render";

vi.mock("@/lib/api-client", () => ({
  apiClient: vi.fn(),
  ApiError: class ApiError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  },
}));

import { apiClient } from "@/lib/api-client";
const mockedApiClient = vi.mocked(apiClient);

const mockInitializeResponse = {
  checkout_url: "https://checkout.chapa.co/payment/test123",
  payment_id: "payment-1",
  tx_ref: "rental_rental-1_1700000000",
};

describe("usePayments hooks", () => {
  beforeEach(() => {
    mockedApiClient.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("useInitializePayment", () => {
    it("calls POST /payments/initialize with rentalId", async () => {
      mockedApiClient.mockResolvedValueOnce(mockInitializeResponse);

      const { result } = renderHookWithProviders(() => useInitializePayment());

      await result.current.mutateAsync("rental-1");

      expect(mockedApiClient).toHaveBeenCalledWith("/payments/initialize", {
        method: "POST",
        body: { rentalId: "rental-1" },
      });
    });

    it("returns checkout_url, payment_id, and tx_ref", async () => {
      mockedApiClient.mockResolvedValueOnce(mockInitializeResponse);

      const { result } = renderHookWithProviders(() => useInitializePayment());

      const response = await result.current.mutateAsync("rental-1");

      expect(response.checkout_url).toBe(
        "https://checkout.chapa.co/payment/test123",
      );
      expect(response.payment_id).toBe("payment-1");
      expect(response.tx_ref).toContain("rental_rental-1");
    });

    it("propagates 400 when rental is not in PENDING state", async () => {
      mockedApiClient.mockRejectedValueOnce(
        new Error("Rental is already CONFIRMED"),
      );

      const { result } = renderHookWithProviders(() => useInitializePayment());

      await expect(result.current.mutateAsync("rental-1")).rejects.toThrow(
        "Rental is already CONFIRMED",
      );
    });

    it("propagates 403 when user is not verified", async () => {
      mockedApiClient.mockRejectedValueOnce(
        new Error("Must verify your ID before making payments"),
      );

      const { result } = renderHookWithProviders(() => useInitializePayment());

      await expect(result.current.mutateAsync("rental-1")).rejects.toThrow(
        "Must verify your ID before making payments",
      );
    });

    it("propagates 409 when payment is already in progress", async () => {
      mockedApiClient.mockRejectedValueOnce(
        new Error("Payment already in progress"),
      );

      const { result } = renderHookWithProviders(() => useInitializePayment());

      await expect(result.current.mutateAsync("rental-1")).rejects.toThrow(
        "Payment already in progress",
      );
    });

    it("propagates 403 when user is not the renter", async () => {
      mockedApiClient.mockRejectedValueOnce(
        new Error("Not authorized to pay for this rental"),
      );

      const { result } = renderHookWithProviders(() => useInitializePayment());

      await expect(result.current.mutateAsync("rental-1")).rejects.toThrow(
        "Not authorized to pay for this rental",
      );
    });
  });
});
