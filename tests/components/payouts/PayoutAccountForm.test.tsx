import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/tests/helpers/render";

vi.mock("@/lib/api-client", () => ({ apiClient: vi.fn() }));

import { apiClient } from "@/lib/api-client";
import { PayoutAccountForm } from "@/components/payouts/PayoutAccountForm";

const api = vi.mocked(apiClient);

beforeEach(() => {
  api.mockReset();
  api.mockImplementation(async (_path: string, options?: any) =>
    options?.method === "PUT" ? { account: options.body } : { account: null },
  );
});

describe("payout account form (F7)", () => {
  it("asks for an account before the first payout and checks the number", async () => {
    const user = userEvent.setup();
    renderWithProviders(<PayoutAccountForm />);
    expect(await screen.findByText(/before your first payout/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText("Name on the account"), "Abebe Kebede");
    await user.type(screen.getByLabelText("Phone number"), "12345");
    await user.click(screen.getByRole("button", { name: "Save payout account" }));
    expect(await screen.findByText(/phone number the account uses/i)).toBeInTheDocument();
    expect(api).not.toHaveBeenCalledWith("/payouts/account", expect.objectContaining({ method: "PUT" }));
  });

  it("saves a bank account with its bank", async () => {
    const user = userEvent.setup();
    renderWithProviders(<PayoutAccountForm />);
    await user.click(await screen.findByLabelText("Bank account"));
    await user.type(screen.getByLabelText("Name on the account"), "Abebe Kebede");
    await user.type(screen.getByLabelText("Account number"), "1000123456789");
    await user.type(screen.getByLabelText("Bank"), "Awash Bank");
    await user.click(screen.getByRole("button", { name: "Save payout account" }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith("/payouts/account", {
        method: "PUT",
        body: { method: "BANK", accountName: "Abebe Kebede", accountNumber: "1000123456789", bankName: "Awash Bank" },
      }),
    );
  });
});
