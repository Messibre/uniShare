import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/tests/helpers/render";

vi.mock("@/lib/api-client", () => ({ apiClient: vi.fn() }));
vi.mock("next/navigation", () => import("./navigation"));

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
  window.history.replaceState(null, "", "/admin?tab=platform");
  vi.mocked(apiClient).mockReset();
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

    await user.type(screen.getByLabelText("Search UniShare's items"), "casio");

    await waitFor(() =>
      expect(listCalls().at(-1)).toMatchObject({ search: "casio" }),
    );
  });

  it("links to the listing and its edit page", async () => {
    renderWithProviders(<AdminPlatformItemsPanel />);
    expect(await screen.findByRole("link", { name: "Casio fx-991" })).toHaveAttribute(
      "href",
      "/items/i1",
    );
    expect(screen.getByRole("link", { name: "Edit Casio fx-991" })).toHaveAttribute(
      "href",
      "/items/i1/edit",
    );
  });

  it("warns about open rentals before it removes an item", async () => {
    const user = userEvent.setup();
    vi.mocked(apiClient).mockResolvedValue({
      items: [{ ...item("i1", "Casio fx-991"), openRentals: 2 }],
      nextCursor: null,
    });
    renderWithProviders(<AdminPlatformItemsPanel />);
    await user.click(await screen.findByRole("button", { name: "Remove Casio fx-991" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("2 rentals of this item still open");
    await user.click(within(dialog).getByRole("button", { name: "Remove item" }));
    await waitFor(() =>
      expect(apiClient).toHaveBeenCalledWith("/admin/items/i1", { method: "DELETE" }),
    );
  });

  it("says what is wrong next to each field, and sends nothing", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminPlatformItemsPanel />);
    await user.click(await screen.findByRole("button", { name: "Add item" }));
    await user.type(screen.getByLabelText("Price a day, in ETB"), "abc");
    await user.click(screen.getByRole("button", { name: "List this item" }));

    expect(screen.getByLabelText("Item name")).toHaveAccessibleDescription("Use 3 to 120 letters.");
    expect(screen.getByLabelText("Item name")).toHaveFocus();
    expect(screen.getByLabelText("Price a day, in ETB")).toHaveAccessibleDescription(
      "Use numbers, like 250 or 250.50.",
    );
    expect(screen.getByText("Choose a category.")).toBeInTheDocument();
    expect(apiClient).not.toHaveBeenCalledWith(
      "/admin/items",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("locks the changes for the read-only demo", async () => {
    renderWithProviders(<AdminPlatformItemsPanel readOnly />);
    expect(await screen.findByRole("button", { name: "Edit Casio fx-991" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Remove Casio fx-991" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add item" })).toBeDisabled();
  });
});
