import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/tests/helpers/render";
import { readFilters } from "@/components/items/browse";

vi.mock("@/lib/api-client", () => ({ apiClient: vi.fn() }));
import { apiClient } from "@/lib/api-client";
const mockedApiClient = vi.mocked(apiClient);

// Next keeps useSearchParams in step with history.pushState; so does this.
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const listeners = new Set<() => void>();
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    window.history[method] = (...args: Parameters<History["pushState"]>) => {
      original(...args);
      listeners.forEach((notify) => notify());
    };
  }
  return {
    useSearchParams: () =>
      new URLSearchParams(
        useSyncExternalStore(
          (notify) => {
            listeners.add(notify);
            return () => listeners.delete(notify);
          },
          () => window.location.search,
        ),
      ),
  };
});

import { ItemsList } from "@/components/items/ItemsList";

const card = (id: string, name: string) => ({
  id,
  name,
  category: "Electronics",
  pricePerDay: 250,
  campusId: "aastu",
  listingStatus: "PUBLISHED" as const,
  ownerType: "USER" as const,
  ownerId: "o",
  createdAt: "",
  updatedAt: "",
});
const page = (items: ReturnType<typeof card>[], nextCursor: string | null = null) => ({
  items,
  total: items.length,
  totalCapped: false,
  curated: items.length,
  nextCursor,
});

const browse = (search = "", initial = page([card("a", "Tent"), card("b", "Lamp")])) => {
  window.history.replaceState(null, "", `/items${search}`);
  return renderWithProviders(
    <ItemsList
      initialData={initial}
      initialFilters={readFilters((key) => new URLSearchParams(search).get(key))}
    />,
  );
};
const status = () => screen.getAllByRole("status")[0];

describe("Browse", () => {
  beforeEach(() => mockedApiClient.mockReset());

  it("shows name, campus and price, and never claims an item is available", () => {
    browse();
    const first = within(screen.getAllByRole("listitem")[0]);
    expect(first.getByRole("heading", { name: "Tent" })).toBeInTheDocument();
    expect(first.getByText("AASTU")).toBeInTheDocument();
    expect(first.getByText("250 ETB")).toBeInTheDocument();
    expect(screen.queryByText(/available/i)).not.toBeInTheDocument();
    expect(status()).toHaveTextContent("2 items");
  });

  it("shows the server's results for a filtered link without asking again", () => {
    browse("?campus=aastu&category=Electronics", page([card("a", "Tent")]));
    expect(status()).toHaveTextContent(
      "1 item in Electronics at Addis Ababa Science and Technology University",
    );
    expect(mockedApiClient).not.toHaveBeenCalled();
  });

  it("puts a search in the address and announces the result", async () => {
    mockedApiClient.mockResolvedValue(page([card("c", "Tripod")]));
    browse("?category=Electronics");
    await userEvent.type(screen.getByRole("searchbox"), "tripod{Enter}");

    expect(await screen.findByRole("heading", { name: "Tripod" })).toBeInTheDocument();
    expect(window.location.search).toBe("?category=Electronics&search=tripod");
    expect(status()).toHaveTextContent("1 item for “tripod” in Electronics");
  });

  it("offers to clear the filters when nothing matches", async () => {
    mockedApiClient.mockResolvedValue(page([card("a", "Tent")]));
    browse("?search=zzz", page([]));
    expect(screen.getByText("Nothing for “zzz”")).toBeInTheDocument();

    await userEvent.click(screen.getAllByRole("button", { name: "Clear filters" })[0]);

    expect(await screen.findByRole("heading", { name: "Tent" })).toBeInTheDocument();
    expect(window.location.search).toBe("");
    expect(screen.getByRole("searchbox")).toHaveValue("");
  });

  it("tells an empty shop from a search without results", () => {
    browse("", page([]));
    expect(screen.getByText("Nothing is listed yet")).toBeInTheDocument();
    expect(screen.queryByText("Clear filters")).not.toBeInTheDocument();
  });

  it("shows a failed load as an error with a retry, not as no results", async () => {
    mockedApiClient.mockRejectedValueOnce(new Error("down"));
    browse();
    await userEvent.type(screen.getByRole("searchbox"), "x{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("The listings didn't load");
    expect(screen.queryByText(/^Nothing/)).not.toBeInTheDocument();

    mockedApiClient.mockResolvedValue(page([card("a", "Tent")]));
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Tent" })).toBeInTheDocument();
  });

  it("adds the next page below and moves focus to its first item", async () => {
    mockedApiClient.mockResolvedValue({
      ...page([card("c", "Tripod")]),
      total: null,
      curated: null,
    });
    browse("", { ...page([card("a", "Tent"), card("b", "Lamp")], "cur"), total: 3, curated: 3 });
    await userEvent.click(screen.getByRole("button", { name: "Show more items" }));

    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(3));
    expect(screen.getByRole("link", { name: /tripod/i })).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Show more items" })).not.toBeInTheDocument();
  });

  it("keeps the shown items when loading more fails", async () => {
    mockedApiClient.mockRejectedValueOnce(new Error("down"));
    browse("", { ...page([card("a", "Tent")], "cur"), total: 3, curated: 3 });
    await userEvent.click(screen.getByRole("button", { name: "Show more items" }));

    expect(await screen.findByText(/next items didn't load/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Tent" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
  });
});

describe("readFilters()", () => {
  it("drops an unknown campus, as the API does", () => {
    expect(readFilters((key) => ({ campus: "mars", search: " tent " })[key])).toEqual({
      search: "tent",
      category: "",
      campus: "",
    });
  });
});
