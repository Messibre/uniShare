import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/tests/helpers/render";
import { useAuthStore } from "@/lib/stores/auth-store";

vi.mock("@/lib/api-client", () => ({ apiClient: vi.fn() }));

import { apiClient } from "@/lib/api-client";
import AdminDisputesPage from "@/app/(dashboard)/admin/disputes/page";

const dispute = {
  id: "d1",
  kind: "RETURN_CONDITION",
  status: "OPEN",
  openedById: "u2",
  notes: "Strap torn",
  resolution: null,
  depositToLender: null,
  reason: null,
  resolvedAt: null,
  createdAt: "2026-12-22T10:00:00.000Z",
  rental: {
    id: "r1",
    status: "DISPUTED",
    renterId: "u1",
    ownerId: "u2",
    startDate: "2026-12-20T00:00:00.000Z",
    endDate: "2026-12-22T00:00:00.000Z",
    handoverAt: "2026-12-20T09:00:00.000Z",
    returnedAt: "2026-12-22T09:00:00.000Z",
    renterCondition: "OK",
    renterConditionNote: null,
    renterConditionPhotoUrl: null,
    ownerCondition: "PROBLEM",
    ownerConditionNote: "Strap torn",
    ownerConditionPhotoUrl: "https://res.cloudinary.com/demo/image/upload/v1/strap.jpg",
    item: { id: "i1", name: "Camera", ownerType: "USER" },
    renter: { id: "u1", fullName: "Rahel", email: "r@aau.edu.et", phone: "0911" },
    owner: { id: "u2", fullName: "Dawit", email: "d@aau.edu.et", phone: "0922" },
    deposit: 500,
  },
};

beforeEach(() => {
  vi.mocked(apiClient).mockReset();
  vi.mocked(apiClient).mockImplementation(async (path: string, options?: any) => {
    if (path === "/admin/disputes") {
      return { disputes: options?.params?.status === "OPEN" ? [dispute] : [] };
    }
    if (path === "/admin") return { stats: {}, readOnly: false };
    return { message: "Dispute resolved" };
  });
  useAuthStore.setState({
    user: { id: "a1", fullName: "Admin", email: "a@unishare.test", role: "ADMIN", isIdVerified: true },
    isAuthenticated: true,
    isLoading: false,
  });
});

describe("admin disputes page", () => {
  it("shows what an admin needs to decide", async () => {
    renderWithProviders(<AdminDisputesPage />);
    expect(await screen.findByText(/opened .* by the owner, dawit: strap torn/i)).toBeInTheDocument();
    expect(screen.getByText(/deposit paid: 500 etb/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "photo" })).toHaveAttribute(
      "href",
      dispute.rental.ownerConditionPhotoUrl,
    );
  });

  it("sends a partial decision with the amount and the reason", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminDisputesPage />);
    await user.click(await screen.findByLabelText(/give part of the deposit/i));
    await user.type(screen.getByLabelText(/to the lender, in etb/i), "120.50");
    await user.type(screen.getByLabelText(/reason/i), "The strap was fine at handover");
    await user.click(screen.getByRole("button", { name: "Decide" }));
    await waitFor(() =>
      expect(apiClient).toHaveBeenCalledWith("/admin/disputes/d1", {
        method: "PATCH",
        body: {
          resolution: "PARTIAL_REFUND",
          depositToLender: "120.50",
          reason: "The strap was fine at handover",
        },
      }),
    );
  });

  it("is for admins only", async () => {
    useAuthStore.setState({
      user: { id: "u1", fullName: "Student", email: "s@aau.edu.et", role: "STUDENT", isIdVerified: true },
    });
    renderWithProviders(<AdminDisputesPage />);
    expect(screen.getByText(/access denied/i)).toBeInTheDocument();
  });
});
