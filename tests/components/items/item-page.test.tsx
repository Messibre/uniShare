import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/tests/helpers/render";
import { useAuthStore } from "@/lib/stores/auth-store";

vi.mock("@/lib/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-client")>()),
  apiClient: vi.fn(),
}));
import { ApiError, apiClient } from "@/lib/api-client";
const mockedApiClient = vi.mocked(apiClient);

const push = vi.fn();
let query = "";
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "i1" }),
  useRouter: () => ({ push, back: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(query),
}));

// The route adds only a server marker around this, which jsdom cannot render.
import { ItemPage } from "@/components/items/ItemPage";

const item = {
  id: "i1",
  name: "Camera",
  description: "A camera",
  category: "Electronics",
  pricePerDay: 200,
  deposit: 50,
  listingStatus: "PUBLISHED",
  ownerType: "USER",
  ownerId: "owner_1",
  owner: { id: "owner_1", fullName: "Hana Bekele" },
  campusId: "aastu",
  meetingPoint: "Library main entrance",
  unavailable: [] as { startDate: string; endDate: string }[],
};

function signIn(user: { id?: string; isIdVerified?: boolean; role?: "STUDENT" | "ADMIN" } = {}) {
  useAuthStore.setState({
    user: {
      id: "renter_1",
      fullName: "Jane",
      email: "j@aau.edu.et",
      role: "STUDENT",
      isIdVerified: true,
      ...user,
    },
    isAuthenticated: true,
    isLoading: false,
  });
}

const show = (over: Record<string, unknown> = {}) => {
  mockedApiClient.mockResolvedValue({ item: { ...item, ...over } });
  return renderWithProviders(<ItemPage />);
};

/** Answers the listing with `item`, and a request with `answer`. */
const answerRequest = (answer: () => unknown, listing: () => unknown = () => item) =>
  mockedApiClient.mockImplementation(async (path: string) =>
    path === "/rentals" ? answer() : { item: listing() },
  );

const hrefOf = async (name: string) =>
  (await screen.findByRole("link", { name })).getAttribute("href");

const day = (name: RegExp) => screen.findByRole("button", { name });
const PICKED = "start=2099-01-10&end=2099-01-13";

describe("item page", () => {
  beforeEach(() => {
    mockedApiClient.mockReset();
    push.mockClear();
    query = "";
    useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: false });
  });

  describe("asking for days", () => {
    it("shows days x price, the deposit and the total, and leaves the return day free", async () => {
      signIn();
      query = PICKED;
      show();

      const rent = await screen.findByText("3 days x 200 ETB");
      expect(rent.parentElement).toHaveTextContent("600 ETB");
      expect(screen.getByText("Deposit, which you get back").parentElement).toHaveTextContent(
        "50 ETB",
      );
      expect(screen.getByText("Total").parentElement).toHaveTextContent("650 ETB");
      expect(screen.getByText(/The return day isn't charged/)).toBeInTheDocument();
    });

    it("says nothing is paid now, and gives the real time limits", async () => {
      signIn();
      show();

      expect(await screen.findByText(/pay nothing/i)).toBeInTheDocument();
      expect(screen.getByText(/the owner has 24 hours to answer/i)).toBeInTheDocument();
      expect(screen.getByText(/10 hours to pay/i)).toBeInTheDocument();
      expect(screen.queryByText(/30 minutes/i)).not.toBeInTheDocument();
    });

    it("sends the days as midnight UTC and opens the new request", async () => {
      signIn();
      query = "start=2099-01-10";
      answerRequest(() => ({ rental: { id: "r_new" } }));
      const user = userEvent.setup();
      renderWithProviders(<ItemPage />);

      await user.click(await day(/ 12 January/));
      await user.click(screen.getByRole("button", { name: "Request these days" }));

      await waitFor(() => expect(push).toHaveBeenCalledWith("/rentals/r_new"));
      expect(mockedApiClient).toHaveBeenCalledWith("/rentals", {
        method: "POST",
        body: {
          itemId: "i1",
          startDate: "2099-01-10T00:00:00.000Z",
          endDate: "2099-01-12T00:00:00.000Z",
        },
      });
      // Back must not offer the days again.
      expect(window.location.search).toBe("");
      // No second request while the next page is on its way.
      expect(screen.getByRole("button", { name: "Sending request…" })).toBeDisabled();
    });

    it("sends focus to the calendar before any day is picked", async () => {
      signIn();
      show();
      const scroll = vi.fn();
      Element.prototype.scrollIntoView = scroll;

      await userEvent.click(await screen.findByRole("button", { name: "Pick your days" }));

      expect(document.activeElement).toHaveAttribute("data-day");
      expect(screen.queryByRole("button", { name: "Request these days" })).not.toBeInTheDocument();
    });

    it("says UniShare answers for its own items", async () => {
      signIn();
      show({ ownerType: "PLATFORM", ownerId: null, owner: null });

      expect(await screen.findByText(/unishare has 24 hours to answer/i)).toBeInTheDocument();
      expect(screen.getByText(/listed by unishare/i)).toBeInTheDocument();
      expect(screen.queryByText(/the owner has 24 hours/i)).not.toBeInTheDocument();
    });

    describe("on 22 December in Addis Ababa", () => {
      beforeEach(() => {
        vi.useFakeTimers({ toFake: ["Date"] });
      });
      afterEach(() => {
        vi.useRealTimers();
      });

      it("starts tomorrow by the date there, not the device's", async () => {
        // 21:30 UTC on the 21st is half past midnight on the 22nd in Addis Ababa.
        vi.setSystemTime(new Date("2026-12-21T21:30:00Z"));
        signIn();
        show();

        expect(await day(/ 22 December/)).toHaveAttribute("aria-disabled", "true");
        expect(await day(/ 23 December/)).not.toHaveAttribute("aria-disabled");
      });
    });

    it("explains the booked days only when there are some", async () => {
      signIn();
      const { unmount } = show();
      await screen.findByRole("grid");
      expect(screen.queryByText("Already booked")).not.toBeInTheDocument();
      unmount();

      show({
        unavailable: [
          { startDate: "2099-01-10T00:00:00.000Z", endDate: "2099-01-12T00:00:00.000Z" },
        ],
      });
      expect(await screen.findByText("Already booked")).toBeInTheDocument();
    });

    it("drops days from the address that someone else has by now", async () => {
      signIn();
      query = PICKED;
      show({
        unavailable: [
          { startDate: "2099-01-11T00:00:00.000Z", endDate: "2099-01-12T00:00:00.000Z" },
        ],
      });

      expect(await screen.findByText(/no longer free/i)).toBeInTheDocument();
      expect(screen.queryByText("Total")).not.toBeInTheDocument();
    });
  });

  describe("when the server refuses", () => {
    const ask = async () =>
      userEvent.click(await screen.findByRole("button", { name: "Request these days" }));

    it("says the days were taken and updates the calendar", async () => {
      signIn();
      query = PICKED;
      let taken = false;
      answerRequest(
        () => {
          taken = true;
          throw new ApiError(409, "Item is already booked for these dates", {});
        },
        () =>
          taken
            ? {
                ...item,
                unavailable: [
                  { startDate: "2099-01-10T00:00:00.000Z", endDate: "2099-01-12T00:00:00.000Z" },
                ],
              }
            : item,
      );
      renderWithProviders(<ItemPage />);
      await ask();

      expect(await screen.findByRole("alert")).toHaveTextContent(/just took those days/i);
      expect(await screen.findByText("Already booked")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Request these days" })).not.toBeInTheDocument();
    });

    it("links to the request the person already made", async () => {
      signIn();
      query = PICKED;
      answerRequest(() => {
        throw new ApiError(409, "You already asked for these dates", { rental: { id: "r_old" } });
      });
      renderWithProviders(<ItemPage />);
      await ask();

      expect(await hrefOf("See your request")).toBe("/rentals/r_old");
    });

    it("keeps the days when the connection drops, so the person can try again", async () => {
      signIn();
      query = PICKED;
      answerRequest(() => {
        throw new TypeError("Failed to fetch");
      });
      renderWithProviders(<ItemPage />);
      await ask();

      expect(await screen.findByRole("alert")).toHaveTextContent(/check your connection/i);
      expect(screen.getByRole("button", { name: "Request these days" })).toBeEnabled();
    });
  });

  describe("who is looking", () => {
    it("carries the picked days through sign in", async () => {
      query = PICKED;
      show();

      const href = await hrefOf("Sign in to request");
      const target = new URL(href!, "http://x").searchParams.get("redirect");
      expect(target).toBe(`/items/i1?${PICKED}`);
    });

    it("shows an unverified renter how to get verified instead of a request button", async () => {
      signIn({ isIdVerified: false });
      query = PICKED;
      show();

      expect(await screen.findByText(/your account isn't verified yet/i)).toBeInTheDocument();
      expect(await hrefOf("Get verified")).toBe("/profile");
      expect(screen.queryByRole("button", { name: "Request these days" })).not.toBeInTheDocument();
    });

    it.each(["PUBLISHED", "PAUSED", "WITHDRAWN"])(
      "lets the owner of a %s listing edit it, not request it",
      async (listingStatus) => {
        signIn({ id: "owner_1" });
        show({ listingStatus });

        expect(await hrefOf("Edit listing")).toBe("/items/i1/edit");
        expect(screen.queryByRole("grid")).not.toBeInTheDocument();
      },
    );

    it("lets an admin edit someone else's listing", async () => {
      signIn({ role: "ADMIN" });
      show();
      expect(await hrefOf("Edit listing")).toBe("/items/i1/edit");
    });

    it("says a paused listing is paused and takes no request", async () => {
      signIn();
      show({ listingStatus: "PAUSED" });

      expect(await screen.findByText("This listing is paused")).toBeInTheDocument();
      expect(screen.queryByRole("grid")).not.toBeInTheDocument();
      expect(screen.queryByText("Edit listing")).not.toBeInTheDocument();
    });
  });

  describe("the facts", () => {
    it("names the campus and shows the meeting point to a signed-in user", async () => {
      signIn();
      show();
      expect(await screen.findByText("Library main entrance")).toBeInTheDocument();
      expect(screen.getByText(/at Addis Ababa Science and Technology University$/)).toBeInTheDocument();
    });

    it("asks a signed-out visitor to sign in to see the meeting point", async () => {
      show({ meetingPoint: undefined });
      const cell = (await screen.findByText("Meeting point")).nextElementSibling;
      expect(cell).toHaveTextContent("Sign in to see where you meet");
    });

    it("explains a generated item and takes no request for it", async () => {
      signIn();
      show({ isSynthetic: true });
      expect(await screen.findByRole("note")).toHaveTextContent(/generated/i);
      expect(screen.getByText("You can't rent this one")).toBeInTheDocument();
      expect(screen.queryByRole("grid")).not.toBeInTheDocument();
    });
  });

  describe("when there is nothing to show", () => {
    it("says a missing item isn't listed", async () => {
      mockedApiClient.mockRejectedValue(new ApiError(404, "Item not found"));
      renderWithProviders(<ItemPage />);
      expect(
        await screen.findByRole("heading", { level: 1, name: "This item isn't listed" }),
      ).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /try again/i })).not.toBeInTheDocument();
    });

    it("offers another try when the item failed to load", async () => {
      mockedApiClient.mockRejectedValueOnce(new ApiError(429, "Too many requests"));
      renderWithProviders(<ItemPage />);
      mockedApiClient.mockResolvedValue({ item });

      await userEvent.click(await screen.findByRole("button", { name: "Try again" }));

      expect(await screen.findByRole("heading", { level: 1, name: "Camera" })).toBeInTheDocument();
    });
  });
});
