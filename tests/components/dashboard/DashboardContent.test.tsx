import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/tests/helpers/render";
import { useAuthStore } from "@/lib/stores/auth-store";

vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>("@/lib/api-client");
  return { ApiError: actual.ApiError, apiClient: vi.fn() };
});
import { apiClient } from "@/lib/api-client";
import { DashboardContent } from "@/components/dashboard/DashboardContent";

const api = vi.mocked(apiClient);
const HOUR = 3600_000;
const at = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();

type Serve = { renter?: unknown[]; items?: unknown[]; fail?: string[]; verified?: boolean };

function serve({ renter = [], items = [], fail = [], verified = true }: Serve) {
  api.mockReset();
  api.mockImplementation(async (path: string, options?: { method?: string; params?: Record<string, unknown> }) => {
    if (fail.includes(path)) throw new TypeError("Failed to fetch");
    if (path === "/payouts") return { earnings: { owed: 0, paid: 0 }, hasAccount: false, payouts: [] };
    if (path === "/rentals") return { rentals: options?.params?.as === "renter" ? renter : [] };
    return { items };
  });
  useAuthStore.setState({
    user: { id: "renter_1", fullName: "Jane Doe", email: "j@aau.edu.et", role: "STUDENT", isIdVerified: verified },
    isAuthenticated: true,
    isLoading: false,
  });
}

const held = {
  id: "r1",
  itemId: "i1",
  renterId: "renter_1",
  ownerId: "owner_1",
  status: "AWAITING_PAYMENT",
  startDate: at(72),
  endDate: at(120),
  totalPrice: 450,
  createdAt: at(-2),
  updatedAt: at(-1),
  holdExpiresAt: at(5.01),
  item: { id: "i1", name: "Camera", category: "Electronics", pricePerDay: 200, deposit: 50 },
  owner: { id: "owner_1", fullName: "Abel Tesfaye", email: "abel@aau.edu.et" },
};

describe("dashboard", () => {
  beforeEach(() => vi.clearAllMocks());

  it("puts what the person has to do first, with its button and time left", async () => {
    serve({ renter: [held] });
    renderWithProviders(<DashboardContent />);
    expect(await screen.findByRole("button", { name: "Pay now" })).toBeEnabled();
    expect(screen.getByText(/^5 hours .*left$/)).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("never shows a failed load as an empty list", async () => {
    serve({ fail: ["/rentals", "/items", "/payouts"] });
    const user = userEvent.setup();
    renderWithProviders(<DashboardContent />);
    expect(await screen.findByText("Your rentals didn't load")).toBeInTheDocument();
    expect(await screen.findByText("Your listings didn't load")).toBeInTheDocument();
    expect(await screen.findByText("Your earnings didn't load")).toBeInTheDocument();
    expect(screen.queryByText(/nothing right now|list nothing yet|find something/i)).not.toBeInTheDocument();

    serve({ renter: [held] });
    await user.click(screen.getAllByRole("button", { name: "Try again" })[0]);
    expect(await screen.findByRole("button", { name: "Pay now" })).toBeInTheDocument();
  });

  it("gives a new person one step: get verified, then find something", async () => {
    serve({ verified: false });
    const { unmount } = renderWithProviders(<DashboardContent />);
    expect(await screen.findByRole("link", { name: "Get verified" })).toHaveAttribute(
      "href",
      "/profile#verification",
    );
    unmount();

    serve({});
    renderWithProviders(<DashboardContent />);
    expect(await screen.findByText("Find something to rent")).toBeInTheDocument();
  });
});
