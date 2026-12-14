import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/tests/helpers/render";

vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>(
    "@/lib/api-client",
  );
  return { ApiError: actual.ApiError, apiClient: vi.fn() };
});
import { apiClient, ApiError } from "@/lib/api-client";
const mockedApiClient = vi.mocked(apiClient);

import { RentalCard } from "@/components/dashboard/RentalCard";

const CHECKOUT = "https://checkout.chapa.co/checkout/payment/abc";
const card = {
  id: "r1",
  status: "PENDING",
  startDate: "2099-01-10T00:00:00.000Z",
  endDate: "2099-01-12T00:00:00.000Z",
  totalPrice: 450,
  item: { name: "Camera" },
  canPay: true,
};

const assign = vi.fn();
const open = vi.fn();

describe("RentalCard pay button", () => {
  beforeEach(() => {
    mockedApiClient.mockReset();
    vi.stubGlobal("location", { ...window.location, assign });
    vi.stubGlobal("open", open);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("starts one checkout however often it is clicked, and sends the renter to Chapa", async () => {
    let resolve!: (v: unknown) => void;
    mockedApiClient.mockReturnValue(new Promise((r) => (resolve = r)) as never);
    const user = userEvent.setup();
    renderWithProviders(<RentalCard {...card} />);

    const pay = screen.getByRole("button", { name: /pay now/i });
    await user.click(pay);
    await user.click(pay);
    expect(mockedApiClient).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: /opening chapa/i })).toBeDisabled();

    resolve({ checkout_url: CHECKOUT, payment_id: "p1", tx_ref: "ush_x" });
    await waitFor(() => expect(assign).toHaveBeenCalledWith(CHECKOUT));
    expect(open).not.toHaveBeenCalled();
    // The page is leaving: the button stays disabled, and a plain link is
    // there in case the browser did not navigate.
    expect(screen.getByRole("button", { name: /opening chapa/i })).toBeDisabled();
    expect(screen.getByRole("link", { name: /open chapa checkout/i })).toHaveAttribute(
      "href",
      CHECKOUT,
    );
  });

  it("shows why the payment could not start and lets the renter try again", async () => {
    mockedApiClient.mockRejectedValueOnce(
      new ApiError(
        502,
        "We couldn't reach the payment provider. Please try again in a few minutes.",
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(<RentalCard {...card} />);

    await user.click(screen.getByRole("button", { name: /pay now/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /couldn't reach the payment provider/i,
    );
    expect(screen.getByRole("button", { name: /pay now/i })).toBeEnabled();
    expect(assign).not.toHaveBeenCalled();
  });

  it("says the renter is offline when the request never reaches the server", async () => {
    mockedApiClient.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const user = userEvent.setup();
    renderWithProviders(<RentalCard {...card} />);

    await user.click(screen.getByRole("button", { name: /pay now/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/offline/i);
  });

  it("hides the pay button from someone who is not the renter", () => {
    renderWithProviders(<RentalCard {...card} canPay={false} />);
    expect(screen.queryByRole("button", { name: /pay/i })).not.toBeInTheDocument();
  });

  it.each(["CONFIRMED", "ACTIVE", "RETURNED", "CANCELLED"])(
    "hides the pay button once the rental is %s",
    (status) => {
      renderWithProviders(<RentalCard {...card} status={status} />);
      expect(screen.queryByRole("button", { name: /pay/i })).not.toBeInTheDocument();
    },
  );
});
