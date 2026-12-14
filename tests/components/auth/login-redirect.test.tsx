import { describe, it, expect, vi, beforeEach } from "vitest";
import { act } from "@testing-library/react";
import { renderWithProviders } from "@/tests/helpers/render";
import { useAuthStore } from "@/lib/stores/auth-store";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  useSearchParams: () =>
    new URLSearchParams({ expired: "1", redirect: "/rentals/r1?payment=success" }),
}));
vi.mock("@/lib/api-client", () => ({ apiClient: vi.fn() }));

import LoginPage from "@/app/(auth)/login/page";

const user = {
  id: "u1",
  fullName: "Jane Doe",
  email: "jane@aau.edu.et",
  role: "STUDENT" as const,
  isIdVerified: true,
};

describe("login page after the session expired during checkout", () => {
  beforeEach(() => replace.mockClear());

  it("waits for the session check instead of trusting the remembered sign-in", () => {
    // Remembered from before checkout; the session check has not answered yet.
    useAuthStore.setState({ user, isAuthenticated: true, isLoading: true });
    renderWithProviders(<LoginPage />);
    expect(replace).not.toHaveBeenCalled();

    // The check finds the session gone: stay here so the renter can sign in.
    act(() => useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: false }));
    expect(replace).not.toHaveBeenCalled();
  });

  it("sends a signed-in user on to the full destination, payment result included", () => {
    useAuthStore.setState({ user, isAuthenticated: true, isLoading: false });
    renderWithProviders(<LoginPage />);
    expect(replace).toHaveBeenCalledWith("/rentals/r1?payment=success");
    expect(replace).not.toHaveBeenCalledWith("/dashboard");
  });
});
