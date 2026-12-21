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
import type { RentalStatus } from "@/lib/rentals/transitions";

const CHECKOUT = "https://checkout.chapa.co/checkout/payment/abc";
const card = {
  id: "r1",
  status: "AWAITING_PAYMENT" as RentalStatus,
  startDate: "2099-01-10T00:00:00.000Z",
  endDate: "2099-01-12T00:00:00.000Z",
  totalPrice: 450,
  createdAt: "2098-12-30T00:00:00.000Z",
  holdExpiresAt: "2099-01-09T00:00:00.000Z",
  item: { name: "Camera" },
  side: "renter" as const,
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

  it("hides the pay button from the owner", () => {
    renderWithProviders(<RentalCard {...card} side="owner" />);
    expect(screen.queryByRole("button", { name: /pay/i })).not.toBeInTheDocument();
    expect(screen.getByText(/held for payment until/i)).toBeInTheDocument();
  });

  it("hides the pay button once the hold has run out", () => {
    renderWithProviders(<RentalCard {...card} holdExpiresAt="2000-01-01T00:00:00.000Z" />);
    expect(screen.queryByRole("button", { name: /pay/i })).not.toBeInTheDocument();
  });

  it.each(["REQUESTED", "CONFIRMED", "ACTIVE", "COMPLETED", "CANCELLED"] as const)(
    "hides the pay button when the rental is %s",
    (status) => {
      renderWithProviders(<RentalCard {...card} status={status} />);
      expect(screen.queryByRole("button", { name: /pay/i })).not.toBeInTheDocument();
    },
  );
});

describe("RentalCard request", () => {
  const request = { ...card, status: "REQUESTED" as RentalStatus, holdExpiresAt: null, createdAt: new Date().toISOString() };

  beforeEach(() => mockedApiClient.mockReset());

  it("tells the renter they are waiting for the owner", () => {
    renderWithProviders(<RentalCard {...request} />);
    expect(screen.getByText(/waiting for the owner/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /approve/i })).not.toBeInTheDocument();
  });

  it("lets the owner approve or decline", async () => {
    mockedApiClient.mockResolvedValue({ rental: { id: "r1", status: "AWAITING_PAYMENT" } } as never);
    const user = userEvent.setup();
    renderWithProviders(<RentalCard {...request} side="owner" />);

    expect(screen.getByRole("button", { name: /decline/i })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: /approve/i }));
    expect(mockedApiClient).toHaveBeenCalledWith("/rentals/r1/status", {
      method: "PATCH",
      body: { status: "AWAITING_PAYMENT" },
    });
  });

  it("offers no answer once the 24 hours are up", () => {
    renderWithProviders(
      <RentalCard {...request} side="owner" createdAt="2000-01-01T00:00:00.000Z" />,
    );
    expect(screen.queryByRole("button", { name: /approve/i })).not.toBeInTheDocument();
  });
});
