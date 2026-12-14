import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { AdminStatsGrid } from "@/components/admin/AdminStatsGrid";

describe("AdminStatsGrid", () => {
  it("shows the item total with the curated count beside it", () => {
    render(
      <AdminStatsGrid
        isLoading={false}
        stats={{
          totalUsers: 3,
          totalRentals: 4,
          totalItems: 1000050,
          curatedItems: 50,
          pendingRentals: 0,
          platformItems: 10,
        }}
      />,
    );
    expect(screen.getByText("1,000,050")).toBeInTheDocument();
    expect(screen.getByText("50 curated")).toBeInTheDocument();
  });
});
