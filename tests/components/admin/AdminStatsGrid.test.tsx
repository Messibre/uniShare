import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AdminStatsGrid } from "@/components/admin/AdminStatsGrid";

const stats = {
  totalUsers: 1000010,
  totalRentals: 2500,
  totalItems: 1000050,
  curatedItems: 50,
  pendingRentals: 3,
  platformItems: 500001,
};

function renderGrid(onOpen = vi.fn()) {
  const view = render(
    <AdminStatsGrid isLoading={false} stats={stats} onOpen={onOpen} />,
  );
  return { onOpen, ...view };
}

describe("AdminStatsGrid", () => {
  it("formats every number and says what it counts", () => {
    const { container } = renderGrid();

    expect(screen.getByText("1,000,010")).toBeInTheDocument();
    expect(screen.getByText("1,000,050")).toBeInTheDocument();
    expect(screen.getByText("2,500")).toBeInTheDocument();
    expect(screen.getByText("500,001")).toBeInTheDocument();
    expect(screen.getByText("Active users")).toBeInTheDocument();
    expect(screen.getByText("50 curated, rest generated")).toBeInTheDocument();
    expect(screen.getByText("Waiting for owner to confirm")).toBeInTheDocument();
    expect(screen.getByText("Owned by UniShare")).toBeInTheDocument();
    expect(container.textContent).not.toContain("uniShare");
  });

  it("opens the matching list when a card is clicked", async () => {
    const user = userEvent.setup();
    const { onOpen } = renderGrid();

    await user.click(screen.getByText("Pending rentals"));
    expect(onOpen).toHaveBeenLastCalledWith("rentals", "PENDING");

    await user.click(screen.getByText("Active users"));
    expect(onOpen).toHaveBeenLastCalledWith("users");

    await user.click(screen.getByText("All rentals"));
    expect(onOpen).toHaveBeenLastCalledWith("rentals");

    await user.click(screen.getByText("Platform items"));
    expect(onOpen).toHaveBeenLastCalledWith("platform");
  });
});
