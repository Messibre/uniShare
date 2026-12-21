import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { renderWithProviders } from "@/tests/helpers/render";
import { focusManager } from "@tanstack/react-query";

const replace = vi.fn();
let search = "";
let pathname = "/rentals/r1";

vi.mock("@/lib/api-client", () => ({ apiClient: vi.fn() }));
import { apiClient } from "@/lib/api-client";
const mockedApiClient = vi.mocked(apiClient);

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(search),
}));

import { PaymentResultBanner } from "@/components/dashboard/PaymentResultBanner";

describe("PaymentResultBanner", () => {
  beforeEach(() => {
    pathname = "/rentals/r1";
    mockedApiClient.mockReset();
    replace.mockClear();
  });

  it("announces a successful payment", () => {
    search = "payment=success";
    render(<PaymentResultBanner />);
    expect(screen.getByRole("status")).toHaveTextContent(/payment received/i);
  });

  it("moves focus to the result so keyboard and screen reader users land on it", () => {
    search = "payment=failed";
    render(<PaymentResultBanner />);
    const banner = screen.getByRole("status");
    expect(banner).toHaveFocus();
    expect(banner).toHaveAttribute("aria-live", "polite");
  });

  it("announces a failed payment and says it can be retried", () => {
    search = "payment=failed";
    render(<PaymentResultBanner />);
    expect(screen.getByRole("status")).toHaveTextContent(/did not go through/i);
  });

  it("tells the renter a refund is coming when the booking was no longer available", () => {
    search = "payment=refund";
    render(<PaymentResultBanner />);
    expect(screen.getByRole("status")).toHaveTextContent(/refund/i);
  });

  describe("while the payment is being confirmed on a rental page", () => {
    beforeEach(() => {
      vi.useFakeTimers({
        toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
      });
      // jsdom does not report the page as visible, and React Query pauses
      // interval polling on hidden pages, as browsers do in background tabs.
      focusManager.setFocused(true);
      search = "payment=pending";
    });
    afterEach(() => {
      focusManager.setFocused(undefined);
      vi.useRealTimers();
    });

    it("checks the rental every 3 seconds and announces success once it is confirmed", async () => {
      let status = "AWAITING_PAYMENT";
      mockedApiClient.mockImplementation(async () => ({ rental: { id: "r1", status } }));

      renderWithProviders(<PaymentResultBanner />);
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(screen.getByRole("status")).toHaveTextContent(/confirming your payment/i);
      expect(screen.getByRole("status")).toHaveFocus();
      expect(mockedApiClient).toHaveBeenCalledWith("/rentals/r1");

      status = "CONFIRMED"; // the webhook confirms the rental
      // A little past the poll: React Query delivers results on setTimeout(0).
      await act(() => vi.advanceTimersByTimeAsync(3100));
      expect(screen.getByRole("status")).toHaveTextContent(/payment received/i);
      // Same live region, so the change is announced and focus stays put.
      expect(screen.getByRole("status")).toHaveFocus();
    });

    it("stops after a minute and says an email will follow", async () => {
      mockedApiClient.mockResolvedValue({ rental: { id: "r1", status: "AWAITING_PAYMENT" } });

      renderWithProviders(<PaymentResultBanner />);
      await act(() => vi.advanceTimersByTimeAsync(61_000));
      expect(screen.getByRole("status")).toHaveTextContent(/still checking.*email/i);
      // One fetch on mount, then one every 3 seconds for a minute.
      expect(mockedApiClient.mock.calls.length).toBeLessThanOrEqual(21);

      const calls = mockedApiClient.mock.calls.length;
      await act(() => vi.advanceTimersByTimeAsync(10_000));
      expect(mockedApiClient.mock.calls.length).toBe(calls);
    });
  });

  it("explains a payment that is still being confirmed", () => {
    pathname = "/dashboard";
    search = "payment=pending";
    render(<PaymentResultBanner />);
    expect(screen.getByRole("status")).toHaveTextContent(/still confirming/i);
  });

  it("removes the payment param from the URL and keeps the others", () => {
    search = "payment=success&tab=owner";
    render(<PaymentResultBanner />);
    expect(replace).toHaveBeenCalledWith("/rentals/r1?tab=owner", {
      scroll: false,
    });
  });

  it("renders nothing and leaves the URL alone without a payment param", () => {
    search = "tab=owner";
    const { container } = render(<PaymentResultBanner />);
    expect(container).toBeEmptyDOMElement();
    expect(replace).not.toHaveBeenCalled();
  });

  it("renders nothing for an unknown payment value", () => {
    search = "payment=hacked";
    const { container } = render(<PaymentResultBanner />);
    expect(container).toBeEmptyDOMElement();
  });
});
