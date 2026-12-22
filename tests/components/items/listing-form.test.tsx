import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/tests/helpers/render";
import { useAuthStore } from "@/lib/stores/auth-store";
import { readAmount } from "@/components/items/listing-form";

vi.mock("@/lib/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-client")>()),
  apiClient: vi.fn(),
}));
import { ApiError, apiClient } from "@/lib/api-client";
const mockedApiClient = vi.mocked(apiClient);

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "i1" }),
  useRouter: () => ({ push }),
}));

import CreateItemPage from "@/app/(dashboard)/items/create/page";
import EditItemPage from "@/app/(dashboard)/items/[id]/edit/page";

const item = {
  id: "i1",
  name: "Camera",
  description: "A camera",
  category: "Electronics",
  pricePerDay: 200,
  deposit: 50,
  imageUrl: "https://res.cloudinary.com/demo/image/upload/a.jpg",
  listingStatus: "PUBLISHED",
  ownerType: "USER",
  ownerId: "owner_1",
  campusId: "aastu",
  meetingPoint: "Library main entrance",
};

function signIn(over: { id?: string; isIdVerified?: boolean; role?: "STUDENT" | "ADMIN" } = {}) {
  useAuthStore.setState({
    user: {
      id: "owner_1",
      fullName: "Hana",
      email: "h@aau.edu.et",
      role: "STUDENT",
      isIdVerified: true,
      campusId: "aastu",
      ...over,
    },
    isAuthenticated: true,
    isLoading: false,
  });
}

const sent = () => {
  const call = mockedApiClient.mock.calls.find(([, options]) => options?.body);
  return { path: call?.[0], method: call?.[1]?.method, body: call?.[1]?.body };
};
/** Answers reads with `listing` and a save with `save`. */
const answer = (save: () => unknown, listing: () => unknown = () => item) =>
  mockedApiClient.mockImplementation(async (_path, options) =>
    options?.body ? save() : { item: listing() },
  );

beforeEach(() => {
  mockedApiClient.mockReset();
  push.mockClear();
  signIn();
});

describe("listing a new item", () => {
  const fill = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.type(screen.getByLabelText("Name"), "Tripod");
    await user.click(screen.getByLabelText("Category"));
    await user.click(await screen.findByRole("option", { name: "Electronics" }));
    await user.type(screen.getByLabelText("Price a day, in ETB"), "1,250.50");
    await user.type(screen.getByLabelText("Meeting point"), "Main gate");
  };

  it("publishes it and opens the listing", async () => {
    answer(() => ({ item: { ...item, id: "new" } }));
    const user = userEvent.setup();
    renderWithProviders(<CreateItemPage />);
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Publish listing" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/items/new"));
    expect(sent()).toMatchObject({
      path: "/items",
      method: "POST",
      body: {
        name: "Tripod",
        category: "Electronics",
        pricePerDay: 1250.5,
        deposit: 0,
        campusId: "aastu",
        meetingPoint: "Main gate",
      },
    });
    expect(screen.getByRole("button", { name: "Publishing…" })).toBeDisabled();
  });

  it("ties each error to its field and sends nothing", async () => {
    const user = userEvent.setup();
    renderWithProviders(<CreateItemPage />);
    await user.type(screen.getByLabelText("Price a day, in ETB"), "0");
    await user.type(screen.getByLabelText(/^Deposit/), "-5");
    await user.click(screen.getByRole("button", { name: "Publish listing" }));

    expect(await screen.findByLabelText("Name")).toHaveAccessibleDescription(/at least 3/i);
    expect(screen.getByLabelText("Name")).toHaveFocus();
    expect(screen.getByLabelText("Category")).toHaveAccessibleDescription(/choose a category/i);
    expect(screen.getByLabelText("Price a day, in ETB")).toHaveAccessibleDescription(/above 0/i);
    expect(screen.getByLabelText(/^Deposit/)).toHaveAccessibleDescription(/amount like/i);
    expect(screen.getByLabelText("Meeting point")).toHaveAccessibleDescription(/where to meet/i);
    expect(mockedApiClient).not.toHaveBeenCalled();
  });

  it("works out what 3 days earn after the 10% commission", async () => {
    const user = userEvent.setup();
    renderWithProviders(<CreateItemPage />);
    await user.type(screen.getByLabelText("Price a day, in ETB"), "450");
    expect(await screen.findByText(/you earn 1,215 ETB/)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "1,350 ETB rent, less UniShare's 10% (135 ETB)",
    );
  });

  it("puts the server's field errors on the fields", async () => {
    answer(() => {
      throw new ApiError(400, "Validation failed", {
        details: { fieldErrors: { name: ["That name is not allowed"] } },
      });
    });
    const user = userEvent.setup();
    renderWithProviders(<CreateItemPage />);
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Publish listing" }));

    await waitFor(() =>
      expect(screen.getByLabelText("Name")).toHaveAccessibleDescription(/not allowed/),
    );
    expect(screen.getByRole("button", { name: "Publish listing" })).toBeEnabled();
    expect(push).not.toHaveBeenCalled();
  });

  it("shows an unverified person what to do instead of the form", () => {
    signIn({ isIdVerified: false });
    renderWithProviders(<CreateItemPage />);
    expect(screen.getByText("Verify your account first")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Get verified" })).toHaveAttribute("href", "/profile");
    expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
  });

  it("asks before leaving with unsaved text", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = userEvent.setup();
    renderWithProviders(<CreateItemPage />);
    await user.click(screen.getByRole("link", { name: "Cancel" }));
    expect(confirm).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("Name"), "T");
    await user.click(screen.getByRole("link", { name: "Cancel" }));
    expect(confirm).toHaveBeenCalledOnce();
  });
});

describe("editing a listing", () => {
  it("saves a removed photo as no photo", async () => {
    answer(() => ({ item }));
    const user = userEvent.setup();
    renderWithProviders(<EditItemPage />);
    await user.click(await screen.findByRole("button", { name: "Remove photo" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/items/i1"));
    expect(sent().path).toBe("/items/i1");
    expect(sent().body).toMatchObject({ imageUrl: null, name: "Camera", pricePerDay: 200 });
    expect(sent().body).not.toHaveProperty("listingStatus");
  });

  it("is not shown to other people", async () => {
    signIn({ id: "someone_else" });
    answer(() => null);
    renderWithProviders(<EditItemPage />);
    expect(await screen.findByText(/only the owner can edit/i)).toBeInTheDocument();
    expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
  });

  it("is open to an admin", async () => {
    signIn({ id: "admin", role: "ADMIN" });
    answer(() => null);
    renderWithProviders(<EditItemPage />);
    expect(await screen.findByLabelText("Name")).toHaveValue("Camera");
  });

  it("tells a missing listing from a failed load", async () => {
    mockedApiClient.mockRejectedValue(new ApiError(404, "Item not found"));
    const { unmount } = renderWithProviders(<EditItemPage />);
    expect(await screen.findByText("This item isn't listed")).toBeInTheDocument();
    unmount();

    mockedApiClient.mockRejectedValue(new ApiError(429, "Too many requests"));
    renderWithProviders(<EditItemPage />);
    expect(await screen.findByText("This listing didn't load")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("pauses at once and keeps the text being typed", async () => {
    let listingStatus = "PUBLISHED";
    answer(
      () => {
        listingStatus = "PAUSED";
        return { item };
      },
      () => ({ ...item, listingStatus }),
    );
    const user = userEvent.setup();
    renderWithProviders(<EditItemPage />);
    await user.type(await screen.findByLabelText("Name"), " kit");
    await user.click(screen.getByRole("button", { name: "Pause listing" }));

    expect(await screen.findByRole("button", { name: "Publish again" })).toBeInTheDocument();
    expect(sent().body).toEqual({ listingStatus: "PAUSED" });
    expect(screen.getByLabelText("Name")).toHaveValue("Camera kit");
  });

  it("asks before withdrawing, and keeps the dialog open with the reason if refused", async () => {
    answer(() => {
      throw new ApiError(
        409,
        "This item has a confirmed or active rental. Try again after it ends.",
      );
    });
    const user = userEvent.setup();
    renderWithProviders(<EditItemPage />);
    await user.click(await screen.findByRole("button", { name: "Withdraw listing" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Withdraw “Camera”?" });
    expect(sent().path).toBeUndefined();

    await user.click(within(dialog).getByRole("button", { name: "Withdraw listing" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      /confirmed or active rental/,
    );
  });

  it("offers no way back for a listing an admin removed", async () => {
    answer(
      () => null,
      () => ({ ...item, listingStatus: "REMOVED" }),
    );
    renderWithProviders(<EditItemPage />);
    expect(await screen.findByText(/an admin removed this listing/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Publish again" })).not.toBeInTheDocument();
  });
});

describe("readAmount()", () => {
  it.each([
    ["250", 250],
    [" 250.50 ", 250.5],
    ["4,000", 4000],
    ["12,50", null],
    ["250 ETB", null],
    ["", null],
  ])("reads %j as %s", (text, amount) => {
    expect(readAmount(text)).toBe(amount);
  });
});
