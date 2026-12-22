import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithProviders } from "@/tests/helpers/render";

vi.mock("@/lib/api-client", () => ({ apiClient: vi.fn() }));
vi.mock("next/navigation", () => import("./navigation"));

import { apiClient } from "@/lib/api-client";
import { AdminRentalsPanel } from "@/components/admin/AdminRentalsPanel";

const day = 24 * 60 * 60 * 1000;
const from = (days: number) => new Date(Math.floor(Date.now() / day + days) * day).toISOString();

const rental = (over: object) => ({
  id: "r1",
  status: "CONFIRMED",
  totalPrice: 700,
  startDate: from(2),
  endDate: from(5),
  createdAt: from(-1),
  holdExpiresAt: null,
  returnedAt: null,
  payment: "SUCCESS",
  refundOwed: false,
  item: { id: "i1", name: "Camera", ownerType: "USER" },
  renter: { id: "u1", fullName: "Rahel" },
  owner: { id: "u2", fullName: "Dawit" },
  ...over,
});

function serve(...rentals: object[]) {
  vi.mocked(apiClient).mockReset();
  vi.mocked(apiClient).mockResolvedValue({ rentals, nextCursor: null });
}

const row = async (name: string) =>
  within((await screen.findByRole("link", { name })).closest("tr")!);

beforeEach(() => window.history.replaceState(null, "", "/admin?tab=rentals"));

describe("AdminRentalsPanel", () => {
  it("says the state and the payment in words, and links to the rental", async () => {
    serve(rental({}));
    renderWithProviders(<AdminRentalsPanel />);
    const camera = await row("Camera");
    expect(camera.getByRole("link")).toHaveAttribute("href", "/rentals/r1");
    expect(camera.getByText("Rahel rents from Dawit")).toBeInTheDocument();
    expect(camera.getByText("Paid and booked")).toBeInTheDocument();
    expect(camera.getByText("Paid")).toBeInTheDocument();
  });

  it("names UniShare as the owner of its own items, and shows an owed refund", async () => {
    serve(
      rental({
        status: "CANCELLED",
        refundOwed: true,
        item: { id: "i1", name: "Camera", ownerType: "PLATFORM" },
      }),
    );
    renderWithProviders(<AdminRentalsPanel />);
    const camera = await row("Camera");
    expect(camera.getByText("Rahel rents from UniShare")).toBeInTheDocument();
    expect(camera.getByText("Paid, refund to send")).toBeInTheDocument();
  });

  it("calls a late rental overdue and an old request expired before the daily job does", async () => {
    serve(
      rental({ id: "r1", status: "ACTIVE", startDate: from(-9), endDate: from(-2) }),
      rental({
        id: "r2",
        status: "REQUESTED",
        createdAt: from(-3),
        payment: null,
        item: { id: "i2", name: "Tent", ownerType: "USER" },
      }),
    );
    renderWithProviders(<AdminRentalsPanel />);
    expect((await row("Camera")).getByText("Overdue")).toBeInTheDocument();
    const tent = await row("Tent");
    expect(tent.getByText("Expired")).toBeInTheDocument();
    expect(tent.getByText("Not paid")).toBeInTheDocument();
  });
});
