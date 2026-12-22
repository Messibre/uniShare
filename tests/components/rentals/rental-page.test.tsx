import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/tests/helpers/render";
import userEvent from "@testing-library/user-event";
import { useAuthStore } from "@/lib/stores/auth-store";

vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>(
    "@/lib/api-client",
  );
  return { ApiError: actual.ApiError, apiClient: vi.fn() };
});
import { apiClient } from "@/lib/api-client";
const mockedApiClient = vi.mocked(apiClient);

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "r1" }),
  useRouter: () => ({ back: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));

import RentalDetailPage from "@/app/(dashboard)/rentals/[id]/page";

const rental = {
  id: "r1",
  itemId: "i1",
  renterId: "renter_1",
  ownerId: "owner_1",
  startDate: "2099-01-10T00:00:00.000Z",
  endDate: "2099-01-12T00:00:00.000Z",
  totalPrice: 450,
  status: "AWAITING_PAYMENT",
  holdExpiresAt: new Date(Date.now() + 5 * 3600_000).toISOString(),
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  item: { id: "i1", name: "Camera", category: "Electronics", pricePerDay: 200, deposit: 50 },
  renter: { id: "renter_1", fullName: "Jane Doe", email: "jane@aau.edu.et" },
  statusLogs: [],
  payments: [
    {
      id: "p1",
      amount: 450,
      status: "FAILED",
      type: "RENTAL_FEE",
      txRef: "ush_0123456789abcdef0123456789abc123",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      metadata: { failure_status: "failed" },
    },
  ],
};

function signIn(id: string, role: "STUDENT" | "ADMIN" = "STUDENT") {
  useAuthStore.setState({
    user: {
      id,
      fullName: "Someone",
      email: "s@aau.edu.et",
      role,
      isIdVerified: true,
    },
    isAuthenticated: true,
    isLoading: false,
  });
}

describe("rental page payment panel", () => {
  beforeEach(() => {
    mockedApiClient.mockReset();
    mockedApiClient.mockResolvedValue({ rental });
  });

  it("shows the renter the last attempt's outcome and a way to retry", async () => {
    signIn("renter_1");
    renderWithProviders(<RentalDetailPage />);
    expect(await screen.findByText(/payment failed/i)).toBeInTheDocument();
    expect(screen.getByText(/chapa could not take the payment/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /try again/i })).toBeEnabled();
  });

  it("shows the owner the payment state but no pay button", async () => {
    signIn("owner_1");
    renderWithProviders(<RentalDetailPage />);
    expect(await screen.findByText(/payment failed/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /try again|pay/i })).not.toBeInTheDocument();
  });
});

describe("rental page status actions", () => {
  const confirmed = { ...rental, status: "CONFIRMED", payments: [] };

  beforeEach(() => {
    mockedApiClient.mockReset();
    mockedApiClient.mockResolvedValue({ rental: confirmed });
  });

  it("shows the renter only what a renter may do", async () => {
    signIn("renter_1");
    renderWithProviders(<RentalDetailPage />);
    expect(await screen.findByRole("button", { name: /^cancel rental$/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /confirm handover/i })).not.toBeInTheDocument();
  });

  it("shows an admin the owner's actions too", async () => {
    // The handover opens on the first day.
    mockedApiClient.mockResolvedValue({
      rental: { ...confirmed, startDate: new Date().toISOString() },
    });
    signIn("admin_1", "ADMIN");
    renderWithProviders(<RentalDetailPage />);
    expect(await screen.findByRole("button", { name: /confirm handover/i })).toBeInTheDocument();
  });
});

describe("rental page request", () => {
  const requested = { ...rental, status: "REQUESTED", holdExpiresAt: null, payments: [] };

  beforeEach(() => {
    mockedApiClient.mockReset();
    mockedApiClient.mockResolvedValue({ rental: requested });
  });

  it("lets the owner approve, and asks before declining", async () => {
    signIn("owner_1");
    const user = userEvent.setup();
    renderWithProviders(<RentalDetailPage />);
    expect(await screen.findByRole("button", { name: "Approve request" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Decline request" }));
    expect(await screen.findByText("Decline Jane's request?")).toBeInTheDocument();
  });

  it("shows the renter they are waiting, with a way to withdraw", async () => {
    signIn("renter_1");
    renderWithProviders(<RentalDetailPage />);
    expect(await screen.findByText(/^waiting for approval/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /withdraw request/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve request" })).not.toBeInTheDocument();
  });

  it("lets any admin answer a request for a platform item", async () => {
    mockedApiClient.mockResolvedValue({
      rental: { ...requested, ownerId: "admin_1", item: { ...requested.item, ownerType: "PLATFORM" } },
    });
    signIn("admin_2", "ADMIN");
    renderWithProviders(<RentalDetailPage />);
    expect(await screen.findByRole("button", { name: "Approve request" })).toBeInTheDocument();
  });
});

describe("rental page return time", () => {
  beforeEach(() => {
    mockedApiClient.mockReset();
  });

  it("shows when the item came back, next to the agreed end date", async () => {
    mockedApiClient.mockResolvedValue({
      rental: {
        ...rental,
        status: "COMPLETED",
        payments: [],
        returnedAt: "2099-01-11T14:30:00.000Z",
      },
    });
    signIn("owner_1");
    renderWithProviders(<RentalDetailPage />);
    expect(await screen.findByText("Returned")).toBeInTheDocument();
    expect(screen.getByText(/11 Jan 2099/)).toBeInTheDocument();
    expect(screen.getByText("Mon 12 Jan")).toBeInTheDocument();
  });

  it("shows no return time before the item comes back", async () => {
    mockedApiClient.mockResolvedValue({
      rental: { ...rental, status: "ACTIVE", payments: [], returnedAt: null },
    });
    signIn("owner_1");
    renderWithProviders(<RentalDetailPage />);
    expect(await screen.findAllByText("Return day", { selector: "dt" })).not.toHaveLength(0);
    expect(screen.queryByText("Returned")).not.toBeInTheDocument();
  });
});
