import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/tests/helpers/render";
import { useAuthStore } from "@/lib/stores/auth-store";

vi.mock("@/lib/api-client", () => ({ apiClient: vi.fn() }));
vi.mock("next/navigation", () => import("./navigation"));

import { apiClient } from "@/lib/api-client";
import AdminPage from "@/app/(dashboard)/admin/page";

const hour = 60 * 60 * 1000;
const from = (ms: number) => new Date(Date.now() + ms).toISOString();

const quiet = {
  pendingRentals: 0,
  platformRequests: 0,
  ownerRequests: 0,
  unverifiedUsers: 0,
  refundsOwed: 0,
  payoutsOwed: 0,
  failedPayments24h: 0,
  openDisputes: 0,
  overdueRentals: 0,
  oldest: {
    platformRequests: null,
    overdueRentals: null,
    openDisputes: null,
    refundsOwed: null,
    payoutsOwed: null,
  } as Record<string, { at: string; label: string } | null>,
};

const busy: typeof quiet = {
  pendingRentals: 5,
  platformRequests: 2,
  ownerRequests: 3,
  unverifiedUsers: 7,
  refundsOwed: 1,
  payoutsOwed: 4,
  failedPayments24h: 2,
  openDisputes: 2,
  overdueRentals: 1,
  oldest: {
    platformRequests: { at: from(5.5 * hour), label: "Arduino kit, Rahel" },
    overdueRentals: { at: from(-72 * hour), label: "Suitcase, Dawit" },
    openDisputes: { at: from(-30 * hour), label: "Camera, Rahel" },
    refundsOwed: { at: from(-50 * hour), label: "Tent, Sara" },
    payoutsOwed: { at: from(-2 * hour), label: "Dawit" },
  },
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
  window.history.replaceState(null, "", "/admin");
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
  it("lists only the admins' own work, the oldest deadline first", async () => {
    serve(busy);
    renderWithProviders(<AdminPage />);

    const queue = await screen.findByRole("region", { name: "Waiting for an admin" });
    await screen.findByRole("heading", { level: 1, name: "10 things need an admin" });
    const rows = within(within(queue).getAllByRole("list")[0]).getAllByRole("link");
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringMatching(/^1 rental is late.*Suitcase, Dawit.*Due back 3 days ago/),
      expect.stringMatching(/^1 refund to send.*Tent, Sara.*Owed for 2 days/),
      expect.stringMatching(/^2 disputes to decide.*First: Camera, Rahel.*Open for 30 h/),
      expect.stringMatching(/^4 payouts to send.*Owed for 2 h/),
      expect.stringMatching(/^2 requests for UniShare gear.*Arduino kit, Rahel.*Expires in 5 h/),
    ]);
    expect(rows[1]).toHaveAttribute("href", "/admin/money");
    expect(rows[2]).toHaveAttribute("href", "/admin/disputes");
  });

  it("keeps what others must do apart from it", async () => {
    serve(busy);
    renderWithProviders(<AdminPage />);
    const note = (await screen.findByText("7 users aren't verified")).closest("ul")!;
    expect(within(note).getByText("3 requests wait for their owners")).toBeInTheDocument();
    expect(within(note).getByText("7 users aren't verified")).toBeInTheDocument();
    expect(within(note).getByText("2 payments failed in the last 24 hours")).toBeInTheDocument();
  });

  it("opens the matching list, already filtered, and takes focus there", async () => {
    const user = userEvent.setup();
    serve(busy);
    renderWithProviders(<AdminPage />);

    await user.click(await screen.findByRole("link", { name: /requests for UniShare gear/ }));
    await waitFor(() =>
      expect(lastParams("/admin/rentals")).toMatchObject({
        status: "REQUESTED",
        ownerType: "PLATFORM",
      }),
    );
    expect(window.location.search).toBe("?tab=rentals&status=platform");
    await waitFor(() => expect(screen.getByRole("tabpanel")).toHaveFocus());
    expect(screen.getByRole("tab", { name: "Rentals" })).toHaveAttribute("aria-selected", "true");

    await user.click(screen.getByText("7 users aren't verified"));
    await waitFor(() =>
      expect(lastParams("/admin/users")).toMatchObject({ isVerified: false }),
    );

    await user.click(screen.getByRole("link", { name: /rental is late/ }));
    await waitFor(() =>
      expect(lastParams("/admin/rentals")).toMatchObject({ status: "OVERDUE" }),
    );
  });

  it("says when nothing needs attention", async () => {
    serve(quiet);
    renderWithProviders(<AdminPage />);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Nothing needs an admin" }),
    ).toBeInTheDocument();
  });

  it("never shows a failed load as nothing to do", async () => {
    vi.mocked(apiClient).mockRejectedValue(new Error("down"));
    renderWithProviders(<AdminPage />);
    expect(await screen.findByText("The queue didn't load")).toBeInTheDocument();
    expect(screen.queryByText("Nothing needs an admin")).not.toBeInTheDocument();
  });
});
