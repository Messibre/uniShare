import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/tests/helpers/render";
import { useAuthStore } from "@/lib/stores/auth-store";

vi.mock("@/lib/api-client", () => ({ apiClient: vi.fn() }));
vi.mock("next/navigation", () => import("./navigation"));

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
let served: unknown = money;

const transfer = (name: string) => screen.findByRole("form", { name });

beforeEach(() => {
  window.history.replaceState(null, "", "/admin/money");
  served = money;
  readOnly = false;
  vi.mocked(apiClient).mockReset();
  vi.mocked(apiClient).mockImplementation(async (path: string) => {
    if (path === "/admin/money") return served;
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
  it("lists refunds, payouts with the account, and owners blocked without one", async () => {
    renderWithProviders(<AdminMoneyPage />);
    expect(await screen.findByRole("heading", { name: "700 ETB to Rahel" })).toBeInTheDocument();
    expect(screen.getByText(/this owner has cancelled 3 paid bookings/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "320 ETB to Dawit" })).toBeInTheDocument();
    expect(screen.getByText("telebirr")).toBeInTheDocument();
    expect(screen.getByText("+251911234567")).toBeInTheDocument();
    expect(screen.getByText("Waits for a payout account")).toBeInTheDocument();
    // Sara has no account, so there is nobody to batch.
    expect(screen.getByRole("button", { name: "Make this week's payouts" })).toBeDisabled();
  });

  it("marks a refund sent with its reference, after a last look", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminMoneyPage />);
    const form = await transfer("Mark 700 ETB to Rahel sent");
    const input = within(form).getByLabelText("Transfer reference");
    await waitFor(() => expect(input).toBeEnabled());
    await user.type(input, "TB-55");
    await user.click(within(form).getByRole("button", { name: "Mark sent" }));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Did you send 700 ETB to Rahel?");
    expect(dialog).toHaveTextContent("You can't undo this");
    expect(within(dialog).getByText("Reference").nextSibling).toHaveTextContent("TB-55");
    expect(apiClient).not.toHaveBeenCalledWith("/admin/money/refunds/rf1", expect.anything());

    await user.click(within(dialog).getByRole("button", { name: "Yes, mark sent" }));
    await waitFor(() =>
      expect(apiClient).toHaveBeenCalledWith("/admin/money/refunds/rf1", {
        method: "PATCH",
        body: { reference: "TB-55" },
      }),
    );
  });

  it("asks for the reference before anything else", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminMoneyPage />);
    const form = await transfer("Mark 320 ETB to Dawit sent");
    const button = within(form).getByRole("button", { name: "Mark sent" });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    expect(within(form).getByRole("alert")).toHaveTextContent("Enter the reference of the transfer.");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("says when a payout has no account, and still lets it be marked sent", async () => {
    served = { ...money, payouts: [{ ...money.payouts[0], account: null }] };
    renderWithProviders(<AdminMoneyPage />);
    expect(await screen.findByText("No payout account")).toBeInTheDocument();
    // The owner may have deleted their account after the batch was built.
    expect(screen.getByRole("form", { name: /to Dawit sent/ })).toBeInTheDocument();
  });

  it("names the owners and the amounts before it builds the batch", async () => {
    served = { ...money, unbatched: [{ ...money.unbatched[0], hasAccount: true }] };
    const user = userEvent.setup();
    renderWithProviders(<AdminMoneyPage />);
    const build = await screen.findByRole("button", { name: "Make this week's payouts" });
    await waitFor(() => expect(build).toBeEnabled());
    await user.click(build);
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Sara").nextSibling).toHaveTextContent("45 ETB");
    await user.click(within(dialog).getByRole("button", { name: "Make payouts" }));
    await waitFor(() =>
      expect(apiClient).toHaveBeenCalledWith("/admin/money/payouts", { method: "POST" }),
    );
  });

  it("never shows a failed load as nothing to send", async () => {
    vi.mocked(apiClient).mockRejectedValue(new Error("down"));
    renderWithProviders(<AdminMoneyPage />);
    expect(await screen.findByText("The money to send didn't load")).toBeInTheDocument();
    expect(screen.queryByText("No money to send")).not.toBeInTheDocument();
  });

  it("is read-only for the demo admin", async () => {
    readOnly = true;
    renderWithProviders(<AdminMoneyPage />);
    await transfer("Mark 700 ETB to Rahel sent");
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /copy account number/i })).not.toBeInTheDocument(),
    );
    screen.getAllByLabelText("Transfer reference").forEach((input) => expect(input).toBeDisabled());
  });
});
