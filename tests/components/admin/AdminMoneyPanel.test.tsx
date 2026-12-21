import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/tests/helpers/render";
import { useAuthStore } from "@/lib/stores/auth-store";

vi.mock("@/lib/api-client", () => ({ apiClient: vi.fn() }));

import { apiClient } from "@/lib/api-client";
import AdminMoneyPage from "@/app/(dashboard)/admin/money/page";

const person = (id: string, fullName: string) => ({ id, fullName, email: `${id}@aau.edu.et`, phone: null });
const money = {
  refunds: [
    {
      id: "rf1",
      amount: 700,
      reason: "CANCELLED",
      status: "OWED",
      reference: null,
      sentAt: null,
      createdAt: "2026-12-20T10:00:00.000Z",
      rental: { id: "r1", itemName: "Camera" },
      borrower: person("u1", "Rahel"),
      txRef: "ush_1",
      lenderCancellations: 3,
      chapaReported: null,
    },
  ],
  payouts: [
    {
      id: "po1",
      amount: 320,
      periodStart: "2026-12-21T00:00:00.000Z",
      status: "OWED",
      reference: null,
      sentAt: null,
      rentals: 2,
      lender: { ...person("u2", "Dawit"), cancellations: 1 },
      account: { method: "TELEBIRR", accountName: "Dawit T", accountNumber: "+251911234567", bankName: null },
    },
  ],
  unbatched: [
    { lenderId: "u3", fullName: "Sara", email: null, amount: 45, rentals: 1, hasAccount: false, cancellations: 0 },
  ],
};

let readOnly = false;

beforeEach(() => {
  readOnly = false;
  vi.mocked(apiClient).mockReset();
  vi.mocked(apiClient).mockImplementation(async (path: string) => {
    if (path === "/admin/money") return money;
    if (path === "/admin") return { stats: {}, readOnly };
    return { message: "ok" };
  });
  useAuthStore.setState({
    user: { id: "a1", fullName: "Admin", email: "a@unishare.test", role: "ADMIN", isIdVerified: true },
    isAuthenticated: true,
    isLoading: false,
  });
});

describe("admin money to send (F5)", () => {
  it("lists refunds, payouts with the account, and lenders blocked without one", async () => {
    renderWithProviders(<AdminMoneyPage />);
    expect(await screen.findByText(/700 ETB to Rahel/)).toBeInTheDocument();
    expect(screen.getByText(/Lender cancelled 3 paid bookings/)).toBeInTheDocument();
    expect(screen.getByText(/320 ETB to Dawit/)).toBeInTheDocument();
    expect(screen.getByText(/telebirr: \+251911234567/)).toBeInTheDocument();
    expect(screen.getByText("Blocked: no payout account")).toBeInTheDocument();
    // Sara has no account, so there is nobody to batch.
    expect(screen.getByRole("button", { name: "Build this week's batch" })).toBeDisabled();
  });

  it("marks a refund sent with its reference", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminMoneyPage />);
    await screen.findByText(/700 ETB to Rahel/);
    const [refundRef] = screen.getAllByLabelText("Transfer reference");
    await user.type(refundRef, "TB-55");
    await user.click(screen.getAllByRole("button", { name: "Mark sent" })[0]);
    await waitFor(() =>
      expect(apiClient).toHaveBeenCalledWith("/admin/money/refunds/rf1", {
        method: "PATCH",
        body: { reference: "TB-55" },
      }),
    );
  });

  it("is read-only for the demo admin", async () => {
    readOnly = true;
    renderWithProviders(<AdminMoneyPage />);
    await screen.findByText(/700 ETB to Rahel/);
    await waitFor(() =>
      screen.getAllByLabelText("Transfer reference").forEach((input) => expect(input).toBeDisabled()),
    );
  });
});
