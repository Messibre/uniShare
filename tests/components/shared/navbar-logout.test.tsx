import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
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

const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ push, replace: vi.fn(), back: vi.fn() }),
}));

import { Navbar } from "@/components/shared/Navbar";

describe("Navbar logout", () => {
  beforeEach(() => {
    push.mockReset();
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
  });

  it("stays on the page until the server has ended the session", async () => {
    // The logout request never answers, as when the server is slow.
    vi.mocked(apiClient).mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    renderWithProviders(<Navbar />);

    await user.click(screen.getByText("DS"));
    await user.click(await screen.findByRole("menuitem", { name: /sign out/i }));

    expect(apiClient).toHaveBeenCalledWith("/auth/logout", { method: "POST" });
    // Leaving now would abort the request and keep the session cookies.
    expect(push).not.toHaveBeenCalled();
  });
});
