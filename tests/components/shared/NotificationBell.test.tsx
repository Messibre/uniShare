import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/tests/helpers/render";
import { useAuthStore } from "@/lib/stores/auth-store";

vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>(
    "@/lib/api-client",
  );
  return { ApiError: actual.ApiError, apiClient: vi.fn() };
});
import { apiClient } from "@/lib/api-client";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));

import { Navbar } from "@/components/shared/Navbar";

const notification = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  type: "REQUEST_APPROVED",
  rentalId: "r1",
  itemName: "Canon camera",
  readAt: null,
  createdAt: "2026-12-21T10:00:00Z",
  ...over,
});

function serve(list: unknown[], unread: number) {
  vi.mocked(apiClient).mockImplementation(async (path: string) => {
    if (path === "/notifications") return { notifications: list, nextCursor: null, unread };
    if (path === "/notifications/read") return { updated: 1, unread: 0 };
    return new Promise(() => {});
  });
}

function signIn() {
  useAuthStore.setState({
    user: {
      id: "u1",
      fullName: "Demo Student",
      email: "d@example.com",
      role: "STUDENT",
      isIdVerified: true,
    },
    isAuthenticated: true,
    isLoading: false,
  });
}

describe("Notification bell", () => {
  beforeEach(() => {
    vi.mocked(apiClient).mockReset();
    signIn();
  });

  it("shows how many notifications are unread", async () => {
    serve([notification("n1"), notification("n2")], 2);
    renderWithProviders(<Navbar />);
    expect(
      await screen.findByRole("button", { name: "Notifications, 2 unread" }),
    ).toBeInTheDocument();
  });

  it("clears the badge when some unread ones are older than the list", async () => {
    vi.mocked(apiClient).mockImplementation(async (path: string) => {
      if (path === "/notifications")
        return { notifications: [notification("n1")], nextCursor: "n1", unread: 7 };
      if (path === "/notifications/read") return { updated: 7, unread: 0 };
      return new Promise(() => {});
    });
    const user = userEvent.setup();
    renderWithProviders(<Navbar />);
    await user.click(await screen.findByRole("button", { name: "Notifications, 7 unread" }));
    await waitFor(() =>
      expect(apiClient).toHaveBeenCalledWith("/notifications/read", {
        method: "POST",
        body: { all: true },
      }),
    );
  });

  it("lists notifications linking to their rental and marks the unread ones read on open", async () => {
    serve(
      [
        notification("n2"),
        notification("n1", { type: "HANDED_OVER", readAt: "2026-12-21T09:00:00Z" }),
      ],
      1,
    );
    const user = userEvent.setup();
    renderWithProviders(<Navbar />);

    await user.click(await screen.findByRole("button", { name: "Notifications, 1 unread" }));

    const approved = await screen.findByRole("menuitem", { name: /request for canon camera was approved/i });
    expect(approved).toHaveAttribute("href", "/rentals/r1");
    expect(screen.getByRole("menuitem", { name: /canon camera was handed over/i })).toBeInTheDocument();

    await waitFor(() =>
      expect(apiClient).toHaveBeenCalledWith("/notifications/read", {
        method: "POST",
        body: { ids: ["n2"] },
      }),
    );
    expect(await screen.findByRole("button", { name: "Notifications" })).toBeInTheDocument();
  });

  it("marks nothing when nothing is unread", async () => {
    serve([], 0);
    const user = userEvent.setup();
    renderWithProviders(<Navbar />);

    await user.click(await screen.findByRole("button", { name: "Notifications" }));

    expect(await screen.findByText("No notifications yet")).toBeInTheDocument();
    expect(apiClient).not.toHaveBeenCalledWith("/notifications/read", expect.anything());
  });

  it("is not shown, and asks for nothing, when signed out", () => {
    useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: false });
    renderWithProviders(<Navbar />);
    expect(screen.queryByRole("button", { name: /notifications/i })).not.toBeInTheDocument();
    expect(apiClient).not.toHaveBeenCalled();
  });
});
