import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/tests/helpers/render";

vi.mock("@/lib/api-client", () => ({ apiClient: vi.fn() }));

import { apiClient } from "@/lib/api-client";
import { AdminNumbers } from "@/components/admin/AdminNumbers";

const stats = {
  totalUsers: 1000010,
  totalRentals: 2500,
  totalItems: 1000050,
  curatedItems: 50,
  pendingRentals: 3,
  platformItems: 500001,
};

beforeEach(() => {
  vi.mocked(apiClient).mockReset();
  vi.mocked(apiClient).mockResolvedValue({ stats, readOnly: false });
});

describe("AdminNumbers", () => {
  it("formats every number and says what it counts", async () => {
    const { container } = renderWithProviders(<AdminNumbers onOpen={vi.fn()} />);

    expect(await screen.findByRole("link", { name: "1,000,010 users" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "2,500 rentals" })).toBeInTheDocument();
    expect(screen.getByText("1,000,050").parentElement).toHaveTextContent(
      "1,000,050 items listed so far",
    );
    expect(screen.getByRole("link", { name: "500,001 of them UniShare's" })).toBeInTheDocument();
    expect(container.textContent).not.toContain("uniShare");
  });

  it("opens the matching list when a number is clicked", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    renderWithProviders(<AdminNumbers onOpen={onOpen} />);

    await user.click(await screen.findByRole("link", { name: /1,000,010 users/ }));
    expect(onOpen).toHaveBeenLastCalledWith("tab=users");
    await user.click(screen.getByRole("link", { name: /rentals/ }));
    expect(onOpen).toHaveBeenLastCalledWith("tab=rentals");
    await user.click(screen.getByRole("link", { name: /UniShare's/ }));
    expect(onOpen).toHaveBeenLastCalledWith("tab=platform");
  });

  it("says the totals didn't load, instead of showing zeros", async () => {
    vi.mocked(apiClient).mockRejectedValue(new Error("down"));
    renderWithProviders(<AdminNumbers onOpen={vi.fn()} />);
    expect(await screen.findByText(/totals didn't load/)).toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
  });
});
