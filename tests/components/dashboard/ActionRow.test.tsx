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

import { ActionRow } from "@/components/dashboard/ActionRow";
import { sortRentals } from "@/components/dashboard/needs";
import { rentalTurn } from "@/components/rentals/turn";
import { useNow } from "@/components/rentals/use-now";
import type { Rental } from "@/lib/hooks/useRentals";
import { useAuthStore } from "@/lib/stores/auth-store";
import type { RentalStatus } from "@/lib/rentals/transitions";

const CHECKOUT = "https://checkout.chapa.co/checkout/payment/abc";
const base: Rental = {
  id: "r1",
  itemId: "i1",
  renterId: "renter_1",
  ownerId: "owner_1",
  status: "AWAITING_PAYMENT",
  startDate: "2099-01-10T00:00:00.000Z",
  endDate: "2099-01-12T00:00:00.000Z",
  totalPrice: 450,
  createdAt: "2098-12-30T00:00:00.000Z",
  updatedAt: "2098-12-30T00:00:00.000Z",
  holdExpiresAt: "2099-01-09T00:00:00.000Z",
  item: { id: "i1", name: "Camera", category: "Electronics", pricePerDay: 200, deposit: 50 },
};
const card = { ...base, side: "renter" as "renter" | "owner" };

/** The rental as a dashboard row, for one of its two sides. */
function Card({ side, ...rental }: Rental & { side: "renter" | "owner" }) {
  const user = { id: `${side}_1`, fullName: "Someone", email: "s@aau.edu.et", role: "STUDENT" as const, isIdVerified: true };
  useAuthStore.setState({ user, isAuthenticated: true, isLoading: false });
  const now = useNow();
  return (
    <ul>
      <ActionRow row={{ rental, turn: rentalTurn(rental, user, now) }} now={now} first />
    </ul>
  );
}

const assign = vi.fn();
const open = vi.fn();

describe("dashboard row, pay button", () => {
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
    renderWithProviders(<Card {...card} />);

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
    renderWithProviders(<Card {...card} />);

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
    renderWithProviders(<Card {...card} />);

    await user.click(screen.getByRole("button", { name: /pay now/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/offline/i);
  });

  it("hides the pay button from the owner", () => {
    renderWithProviders(<Card {...card} side="owner" />);
    expect(screen.queryByRole("button", { name: /pay/i })).not.toBeInTheDocument();
    expect(screen.getByText(/payment due by/i)).toBeInTheDocument();
  });

  it("hides the pay button once the hold has run out", () => {
    renderWithProviders(<Card {...card} holdExpiresAt="2000-01-01T00:00:00.000Z" />);
    expect(screen.queryByRole("button", { name: /pay/i })).not.toBeInTheDocument();
  });

  it.each(["REQUESTED", "CONFIRMED", "ACTIVE", "COMPLETED", "CANCELLED"] as const)(
    "hides the pay button when the rental is %s",
    (status) => {
      renderWithProviders(<Card {...card} status={status} />);
      expect(screen.queryByRole("button", { name: /pay/i })).not.toBeInTheDocument();
    },
  );
});

describe("dashboard row, request", () => {
  const request = { ...card, status: "REQUESTED" as RentalStatus, holdExpiresAt: null, createdAt: new Date().toISOString() };

  beforeEach(() => mockedApiClient.mockReset());

  it("tells the renter they are waiting for the owner", () => {
    renderWithProviders(<Card {...request} />);
    expect(screen.getByText(/waiting for/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /approve/i })).not.toBeInTheDocument();
  });

  it("lets the owner approve or decline", async () => {
    mockedApiClient.mockResolvedValue({ rental: { id: "r1", status: "AWAITING_PAYMENT" } } as never);
    const user = userEvent.setup();
    renderWithProviders(<Card {...request} side="owner" />);

    expect(screen.getByRole("button", { name: /decline/i })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: /approve/i }));
    expect(mockedApiClient).toHaveBeenCalledWith("/rentals/r1/status", {
      method: "PATCH",
      body: { status: "AWAITING_PAYMENT" },
    });
  });

  it("offers no answer once the 24 hours are up", () => {
    renderWithProviders(
      <Card {...request} side="owner" createdAt="2000-01-01T00:00:00.000Z" />,
    );
    expect(screen.queryByRole("button", { name: /approve/i })).not.toBeInTheDocument();
  });
});

describe("what needs the person now", () => {
  const NOW = Date.parse("2099-01-01T09:00:00Z");
  const HOUR = 3600_000;
  const at = (hours: number) => new Date(NOW + hours * HOUR).toISOString();
  const me = { id: "renter_1" };
  const ids = (rows: { rental: Rental }[]) => rows.map((r) => r.rental.id);

  it("lists only the person's own turns, soonest deadline first", () => {
    const { needs, open } = sortRentals(
      [
        { ...base, id: "pay-later", holdExpiresAt: at(9) },
        { ...base, id: "pay-soon", holdExpiresAt: at(2) },
        { ...base, id: "late", status: "OVERDUE", startDate: at(-96), endDate: at(-48) },
        { ...base, id: "waiting", status: "REQUESTED", createdAt: at(-1) },
      ],
      me,
      NOW,
    );
    expect(ids(needs)).toEqual(["late", "pay-soon", "pay-later"]);
    expect(open).toHaveLength(4);
  });

  it("reminds of a return only when its day is near", () => {
    const active = { ...base, status: "ACTIVE" as RentalStatus, startDate: at(-24) };
    const { needs } = sortRentals(
      [
        { ...active, id: "near", endDate: at(20) },
        { ...active, id: "far", endDate: at(24 * 6) },
      ],
      me,
      NOW,
    );
    expect(ids(needs)).toEqual(["near"]);
  });

  it("puts a request nobody answered in time with the past ones", () => {
    const { needs, open, past } = sortRentals(
      [{ ...base, status: "REQUESTED", createdAt: at(-25) }],
      { id: "owner_1" },
      NOW,
    );
    expect([needs.length, open.length, past.length]).toEqual([0, 0, 1]);
  });
});
