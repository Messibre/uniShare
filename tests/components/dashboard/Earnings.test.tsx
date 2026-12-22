import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/tests/helpers/render";
import { useAuthStore } from "@/lib/stores/auth-store";

vi.mock("@/lib/api-client", () => ({ apiClient: vi.fn() }));

import { apiClient } from "@/lib/api-client";
import { DashboardContent } from "@/components/dashboard/DashboardContent";

beforeEach(() => {
  vi.mocked(apiClient).mockReset();
  vi.mocked(apiClient).mockImplementation(async (path: string) => {
    if (path === "/payouts") return { earnings: { owed: 1261.59, paid: 320 }, hasAccount: false };
    if (path === "/rentals") return { rentals: [] };
    return { items: [] };
  });
  useAuthStore.setState({
    user: { id: "owner_1", fullName: "Sara Lender", email: "s@aau.edu.et", role: "STUDENT", isIdVerified: true },
    isAuthenticated: true,
    isLoading: false,
  });
});

describe("owner earnings on the dashboard", () => {
  it("shows what is owed and paid, and asks for a payout account", async () => {
    renderWithProviders(<DashboardContent />);
    expect(await screen.findByText("1,261.59 ETB")).toBeInTheDocument();
    expect(screen.getByText("320 ETB")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add a payout account" })).toHaveAttribute(
      "href",
      "/settings#payouts",
    );
  });
});
