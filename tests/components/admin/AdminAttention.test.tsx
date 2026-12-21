import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/tests/helpers/render";
import { useAuthStore } from "@/lib/stores/auth-store";

vi.mock("@/lib/api-client", () => ({ apiClient: vi.fn() }));

import { apiClient } from "@/lib/api-client";
import AdminPage from "@/app/(dashboard)/admin/page";

const busy = {
  pendingRentals: 3,
  unverifiedUsers: 7,
  needsRefund: 1,
  refunds: [
    {
      id: "p1",
      txRef: "unishare-tx-1",
      amount: 450,
      createdAt: "2026-12-13T08:00:00.000Z",
      EndUser: { fullName: "Abebe Kebede", email: "abebe@aau.edu.et" },
    },
  ],
  failedPayments24h: 2,
  openDisputes: 2,
  overdueRentals: 1,
};

const quiet = {
  pendingRentals: 0,
  unverifiedUsers: 0,
  needsRefund: 0,
  refunds: [],
  failedPayments24h: 0,
  openDisputes: 0,
  overdueRentals: 0,
};

function serve(attention: typeof busy) {
  vi.mocked(apiClient).mockImplementation(async (path: string) => {
    if (path === "/admin/attention") return { attention };
    if (path === "/admin") {
      return {
        stats: {
          totalUsers: 0,
          totalRentals: 0,
          totalItems: 0,
          curatedItems: 0,
          pendingRentals: 0,
          platformItems: 0,
        },
      };
    }
    if (path === "/admin/users") return { users: [], nextCursor: null };
    if (path === "/admin/rentals") return { rentals: [], nextCursor: null };
    return {};
  });
}

function lastParams(path: string) {
  const calls = vi.mocked(apiClient).mock.calls.filter(([p]) => p === path);
  return (calls.at(-1)?.[1] as any)?.params;
}

beforeEach(() => {
  useAuthStore.setState({
    user: {
      id: "a1",
      fullName: "Admin",
      email: "admin@unishare.test",
      role: "ADMIN",
      isIdVerified: true,
    },
    isAuthenticated: true,
    isLoading: false,
  });
});

describe("Needs-attention queue", () => {
  it("lists what needs an admin, with the payments to refund", async () => {
    serve(busy);
    renderWithProviders(<AdminPage />);

    expect(
      await screen.findByText("3 requests waiting for an answer"),
    ).toBeInTheDocument();
    expect(screen.getByText("7 users not verified yet")).toBeInTheDocument();
    expect(screen.getByText("1 payment needs a refund")).toBeInTheDocument();
    expect(screen.getByText(/unishare-tx-1/)).toBeInTheDocument();
    expect(
      screen.getByText("2 payments failed in the last 24 hours"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /2 disputes waiting for a decision/ }),
    ).toHaveAttribute("href", "/admin/disputes");
    expect(screen.getByText("1 rental overdue")).toBeInTheDocument();
  });

  it("opens the matching list, already filtered", async () => {
    const user = userEvent.setup();
    serve(busy);
    renderWithProviders(<AdminPage />);

    await user.click(
      await screen.findByText("3 requests waiting for an answer"),
    );
    await waitFor(() =>
      expect(lastParams("/admin/rentals")).toMatchObject({ status: "REQUESTED" }),
    );

    await user.click(screen.getByText("7 users not verified yet"));
    await waitFor(() =>
      expect(lastParams("/admin/users")).toMatchObject({ isVerified: false }),
    );

    await user.click(screen.getByText("1 rental overdue"));
    await waitFor(() =>
      expect(lastParams("/admin/rentals")).toMatchObject({ status: "OVERDUE" }),
    );
  });

  it("says when nothing needs attention", async () => {
    serve(quiet);
    renderWithProviders(<AdminPage />);
    expect(
      await screen.findByText("Nothing needs your attention right now."),
    ).toBeInTheDocument();
  });
});
