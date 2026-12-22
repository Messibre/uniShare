import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/tests/helpers/render";
import { useAuthStore } from "@/lib/stores/auth-store";
import type { Payment, Rental } from "@/lib/hooks/useRentals";

vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>(
    "@/lib/api-client",
  );
  return { ApiError: actual.ApiError, apiClient: vi.fn() };
});
import { apiClient, ApiError } from "@/lib/api-client";
const mockedApiClient = vi.mocked(apiClient);

import { MoneyReceipt } from "@/components/rentals/MoneyReceipt";
import { rentalTurn } from "@/components/rentals/turn";
import { TurnPanel } from "@/components/rentals/TurnPanel";

const NOW = new Date("2099-01-01T12:00:00Z");
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000).toISOString();
const minutesAhead = (m: number) => minutesAgo(-m);

const renter = {
  id: "renter_1",
  fullName: "Jane Doe",
  email: "jane@aau.edu.et",
  role: "STUDENT" as const,
  isIdVerified: true,
  phone: "0911111111",
};

function payment(overrides: Partial<Payment>): Payment {
  return {
    id: "p1",
    amount: 450,
    status: "PENDING",
    type: "RENTAL_FEE",
    txRef: "ush_0123456789abcdef0123456789abc123",
    createdAt: minutesAgo(5),
    updatedAt: minutesAgo(5),
    metadata: null,
    ...overrides,
  };
}

function rental(overrides: Partial<Rental> = {}): Rental {
  return {
    id: "r1",
    itemId: "i1",
    renterId: "renter_1",
    ownerId: "owner_1",
    startDate: "2099-01-10T00:00:00.000Z",
    endDate: "2099-01-12T00:00:00.000Z",
    totalPrice: 450,
    status: "AWAITING_PAYMENT",
    holdExpiresAt: minutesAhead(20),
    createdAt: minutesAgo(10),
    updatedAt: minutesAgo(10),
    item: { id: "i1", name: "Camera", category: "Electronics", pricePerDay: 200, deposit: 50 },
    payments: [],
    ...overrides,
  };
}

function renderPanel(r: Rental, { isRenter = true } = {}) {
  const turn = rentalTurn(r, { id: isRenter ? "renter_1" : "owner_1" });
  return renderWithProviders(
    <>
      <TurnPanel rental={r} turn={turn} answer={null} now={Date.now()} />
      <MoneyReceipt rental={r} turn={turn} />
    </>,
  );
}

describe("paying on the rental page", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    useAuthStore.setState({ user: renter, isAuthenticated: true, isLoading: false });
    mockedApiClient.mockReset();
    vi.stubGlobal("location", { ...window.location, assign: vi.fn() });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("breaks the price down and says how long the renter has to pay", () => {
    renderPanel(rental());
    expect(screen.getByText("Rent, 2 days at 200 ETB")).toBeInTheDocument();
    expect(screen.getByText("Deposit")).toBeInTheDocument();
    expect(screen.getByText(/not paid/i)).toBeInTheDocument();
    expect(screen.getByText("20 minutes left")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pay 450 ETB with Chapa" })).toBeEnabled();
    expect(screen.getByText(/you leave unishare to pay/i)).toBeInTheDocument();
  });

  it("shows amounts with thousands separators and santim", () => {
    renderPanel(
      rental({
        totalPrice: 2550.5,
        item: { id: "i1", name: "Camera", category: "Electronics", pricePerDay: 1250.25, deposit: 50 },
      }),
    );
    expect(screen.getByText("Rent, 2 days at 1,250.25 ETB")).toBeInTheDocument();
    expect(screen.getByText("2,500.50 ETB")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pay 2,550.50 ETB with Chapa" })).toBeEnabled();
  });

  it("still breaks the price down when float maths would drift", () => {
    // As floats, 2 * 19.99 + 0.01 is 39.989999999999995, not 39.99.
    renderPanel(
      rental({
        totalPrice: 39.99,
        item: { id: "i1", name: "Camera", category: "Electronics", pricePerDay: 19.99, deposit: 0.01 },
      }),
    );
    expect(screen.getByText("Rent, 2 days at 19.99 ETB")).toBeInTheDocument();
  });

  it("counts down in hours and gives the time of the deadline", () => {
    renderPanel(rental({ holdExpiresAt: minutesAhead(9 * 60 + 5) }));
    expect(screen.getByText("9 hours 5 minutes left")).toBeInTheDocument();
    expect(screen.getByText("Tomorrow, 00:05")).toBeInTheDocument();
  });

  it("releases the dates and offers no pay button once the hold ends", () => {
    renderPanel(rental({ holdExpiresAt: minutesAgo(1) }));
    expect(screen.getByText(/time to pay ran out/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /pay/i })).not.toBeInTheDocument();
  });

  it("tells the renter they wait for the owner, with nothing to pay yet", () => {
    renderPanel(rental({ status: "REQUESTED", holdExpiresAt: null }));
    expect(screen.getByText(/waiting for the owner|waiting for .* to answer/i)).toBeInTheDocument();
    expect(screen.getByText(/nothing to pay yet/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /pay/i })).not.toBeInTheDocument();
  });

  it("explains a failed attempt, shows its reference and offers to try again", () => {
    renderPanel(
      rental({
        payments: [payment({ status: "FAILED", metadata: { failure_status: "cancelled" } })],
      }),
    );
    expect(screen.getByText(/payment failed/i)).toBeInTheDocument();
    expect(screen.getByText(/the payment was cancelled on chapa/i)).toBeInTheDocument();
    expect(screen.getByText(/abc123/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /try again/i })).toBeEnabled();
  });

  it("lets the renter go back to a checkout that is still open", () => {
    renderPanel(rental({ payments: [payment({ status: "PENDING" })] }));
    expect(screen.getByText(/checkout opened, not finished/i)).toBeInTheDocument();
    // An open checkout does not extend the hold.
    expect(screen.getByText("20 minutes left")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /continue to chapa/i })).toBeEnabled();
  });

  it("shows a receipt once the rental is paid, and no pay button", () => {
    renderPanel(
      rental({
        status: "CONFIRMED",
        payments: [
          payment({ id: "old", status: "FAILED", createdAt: minutesAgo(9) }),
          payment({ status: "SUCCESS", updatedAt: "2099-01-01T11:58:00.000Z" }),
        ],
      }),
    );
    const receipt = screen.getByRole("region", { name: "Money" });
    expect(within(receipt).getAllByText("450 ETB")).toHaveLength(2);
    expect(within(receipt).getByText(/1 jan 2099/i)).toBeInTheDocument();
    expect(within(receipt).getByText(/abc123/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /pay|try again/i })).not.toBeInTheDocument();
  });

  it("tells the renter a refund is due when the money arrived too late", () => {
    renderPanel(
      rental({ status: "CANCELLED", payments: [payment({ status: "NEEDS_REFUND" })] }),
    );
    expect(screen.getByText(/refund owed to you/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /pay/i })).not.toBeInTheDocument();
  });

  it("shows the owner the payment state without a pay button", () => {
    renderPanel(rental(), { isRenter: false });
    expect(screen.getByText(/not paid/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /pay/i })).not.toBeInTheDocument();
  });

  it("shows an unverified renter how to get verified instead of a pay button", () => {
    useAuthStore.setState({ user: { ...renter, isIdVerified: false } });
    renderPanel(rental());
    expect(screen.getByText(/your account is not verified/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /get verified/i })).toHaveAttribute(
      "href",
      "/profile#verification",
    );
    expect(screen.queryByRole("button", { name: /pay/i })).not.toBeInTheDocument();
  });

  it("asks the renter to fix a phone number Chapa cannot use", () => {
    useAuthStore.setState({ user: { ...renter, phone: "12345" } });
    renderPanel(rental());
    expect(screen.getByRole("link", { name: /fix your phone number/i })).toHaveAttribute(
      "href",
      "/profile#details",
    );
    expect(screen.getByRole("button", { name: /pay 450 etb/i })).toBeEnabled();
  });

  it("points to the profile when Chapa rejects the account's contact details", async () => {
    mockedApiClient.mockRejectedValueOnce(
      new ApiError(422, "Chapa did not accept the phone number or email on your account.", {
        code: "CONTACT_INVALID",
      }),
    );
    const user = userEvent.setup();
    renderPanel(rental());

    await user.click(screen.getByRole("button", { name: /pay 450 etb/i }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/did not accept the phone number/i);
    expect(within(alert).getByRole("link", { name: /update your phone/i })).toHaveAttribute(
      "href",
      "/profile#details",
    );
  });

  it("shows the verification notice when the server says the ID is not verified", async () => {
    mockedApiClient.mockRejectedValueOnce(
      new ApiError(403, "Must verify your ID before making payments", {
        code: "ID_NOT_VERIFIED",
      }),
    );
    const user = userEvent.setup();
    renderPanel(rental());

    await user.click(screen.getByRole("button", { name: /pay 450 etb/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/your account is not verified/i);
  });
});
