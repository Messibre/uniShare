import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/tests/helpers/render";
import { useAuthStore } from "@/lib/stores/auth-store";

vi.mock("@/lib/api-client", () => ({ apiClient: vi.fn() }));
import { apiClient } from "@/lib/api-client";
const mockedApiClient = vi.mocked(apiClient);

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "i1" }),
  useRouter: () => ({ push, back: vi.fn(), replace: vi.fn() }),
}));

import ItemDetailPage from "@/app/(dashboard)/items/[id]/page";

const item = {
  id: "i1",
  name: "Camera",
  description: "A camera",
  category: "Electronics",
  pricePerDay: 200,
  deposit: 50,
  status: "AVAILABLE",
  listingStatus: "PUBLISHED",
  ownerId: "owner_1",
  owner: { fullName: "Owner" },
};

function signIn(isIdVerified: boolean) {
  useAuthStore.setState({
    user: { id: "renter_1", fullName: "Jane", email: "j@aau.edu.et", role: "STUDENT", isIdVerified },
    isAuthenticated: true,
    isLoading: false,
  });
}

describe("item page booking panel", () => {
  beforeEach(() => {
    mockedApiClient.mockReset();
    push.mockClear();
  });

  it("shows an unverified renter how to get verified instead of a Rent button", async () => {
    signIn(false);
    mockedApiClient.mockResolvedValue({ item });
    renderWithProviders(<ItemDetailPage />);

    expect(await screen.findByText(/your id is not verified/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /verification status/i })).toHaveAttribute(
      "href",
      "/settings",
    );
    expect(screen.queryByRole("button", { name: /rent now/i })).not.toBeInTheDocument();
  });

  it("sends the renter to the new rental to pay, and says payment confirms it", async () => {
    signIn(true);
    mockedApiClient.mockImplementation(async (path: string) =>
      path === "/rentals" ? { rental: { id: "r_new" } } : { item },
    );
    const user = userEvent.setup();
    renderWithProviders(<ItemDetailPage />);

    await screen.findByRole("button", { name: /rent now/i });
    expect(screen.getByText(/pay within 30 minutes/i)).toBeInTheDocument();
    expect(screen.queryByText(/until the owner confirms/i)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/start date/i), { target: { value: "2099-01-10" } });
    fireEvent.change(screen.getByLabelText(/end date/i), { target: { value: "2099-01-12" } });
    await user.click(screen.getByRole("button", { name: /rent now/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/rentals/r_new"));
  });

  it("names the pickup campus", async () => {
    signIn(true);
    mockedApiClient.mockResolvedValue({ item: { ...item, campusId: "aastu" } });
    renderWithProviders(<ItemDetailPage />);

    expect(await screen.findByText("Pickup campus")).toBeInTheDocument();
    expect(
      screen.getByText("Addis Ababa Science and Technology University"),
    ).toBeInTheDocument();
  });

  it("shows the meeting point to a signed-in user", async () => {
    signIn(true);
    mockedApiClient.mockResolvedValue({
      item: { ...item, meetingPoint: "Library main entrance" },
    });
    renderWithProviders(<ItemDetailPage />);

    expect(await screen.findByText("Library main entrance")).toBeInTheDocument();
  });

  it("asks a signed-out visitor to sign in to see the meeting point", async () => {
    useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: false });
    mockedApiClient.mockResolvedValue({ item });
    renderWithProviders(<ItemDetailPage />);

    expect(
      await screen.findByText(/sign in to see the meeting point/i),
    ).toBeInTheDocument();
  });

  it("says a paused listing is paused and offers no Rent button", async () => {
    signIn(true);
    mockedApiClient.mockResolvedValue({
      item: { ...item, listingStatus: "PAUSED" },
    });
    renderWithProviders(<ItemDetailPage />);

    expect(await screen.findByText(/this item is currently/i)).toHaveTextContent(
      /paused/i,
    );
    expect(screen.queryByRole("button", { name: /rent now/i })).not.toBeInTheDocument();
  });
});
