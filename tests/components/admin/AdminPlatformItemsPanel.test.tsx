import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/tests/helpers/render";

vi.mock("@/lib/api-client", () => ({ apiClient: vi.fn() }));

import { apiClient } from "@/lib/api-client";
import { AdminPlatformItemsPanel } from "@/components/admin/AdminPlatformItemsPanel";

const item = (id: string, name: string) => ({
  id,
  name,
  category: "Electronics",
  pricePerDay: 20,
  deposit: 0,
  listingStatus: "PUBLISHED",
  isSynthetic: false,
  createdAt: "2026-12-01T00:00:00.000Z",
});

function listCalls() {
  return vi
    .mocked(apiClient)
    .mock.calls.filter(([path]) => path === "/admin/items")
    .map(([, options]) => (options as any).params);
}

beforeEach(() => {
  vi.mocked(apiClient).mockImplementation(async (_path, options: any) => {
    if (options?.params?.cursor === "i1") {
      return { items: [item("i2", "Lab coat")], nextCursor: null };
    }
    return { items: [item("i1", "Casio fx-991")], nextCursor: "i1" };
  });
});

describe("AdminPlatformItemsPanel", () => {
  it("loads one page and fetches the next only when asked", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminPlatformItemsPanel />);

    expect(await screen.findByText("Casio fx-991")).toBeInTheDocument();
    expect(screen.queryByText("Lab coat")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Load more" }));

    expect(await screen.findByText("Lab coat")).toBeInTheDocument();
    expect(screen.getByText("Casio fx-991")).toBeInTheDocument();
    expect(listCalls().at(-1)).toMatchObject({ cursor: "i1" });
    expect(
      screen.queryByRole("button", { name: "Load more" }),
    ).not.toBeInTheDocument();
  });

  it("sends the search to the server", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminPlatformItemsPanel />);
    await screen.findByText("Casio fx-991");

    await user.type(screen.getByLabelText("Search platform items"), "casio");

    await waitFor(() =>
      expect(listCalls().at(-1)).toMatchObject({ search: "casio" }),
    );
  });
});
