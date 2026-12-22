import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders, resetAuthStore } from "@/tests/helpers/render";
import { useAuthStore } from "@/lib/stores/auth-store";

vi.mock("@/lib/api-client", () => ({ apiClient: vi.fn() }));
vi.mock("next/navigation", () => import("./navigation"));

import { apiClient } from "@/lib/api-client";
import { AdminFrame } from "@/components/admin/AdminFrame";

const admin = { id: "a1", fullName: "Admin", email: "a@unishare.test", role: "ADMIN", isIdVerified: true } as const;

function serve(me: () => Promise<unknown>) {
  vi.mocked(apiClient).mockImplementation(async (path: string) => {
    if (path === "/auth/me") return me();
    if (path === "/admin/attention") {
      return { attention: { openDisputes: 2, refundsOwed: 1, payoutsOwed: 3, oldest: {} } };
    }
    return { stats: {}, readOnly: false };
  });
}

const frame = <AdminFrame>the page</AdminFrame>;
const refused = () => screen.queryByText("This page is for admins");

beforeEach(() => {
  window.history.replaceState(null, "", "/admin/disputes");
  resetAuthStore();
});

describe("AdminFrame", () => {
  it("waits for the session before it refuses, then lets an admin in", async () => {
    let answer!: (value: unknown) => void;
    serve(() => new Promise((resolve) => (answer = resolve)));
    renderWithProviders(frame);

    expect(await screen.findByText("Loading disputes")).toBeInTheDocument();
    expect(refused()).not.toBeInTheDocument();

    answer({ user: admin });
    expect(await screen.findByText("the page")).toBeInTheDocument();
    expect(refused()).not.toBeInTheDocument();
  });

  it("asks a visitor without a session to sign in and come back", async () => {
    serve(() => Promise.reject(Object.assign(new Error("Unauthorized"), { status: 401 })));
    renderWithProviders(frame);
    expect(await screen.findByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login?redirect=%2Fadmin%2Fdisputes",
    );
  });

  it("offers another try when the check itself fails", async () => {
    serve(() => Promise.reject(Object.assign(new Error("down"), { status: 500 })));
    renderWithProviders(frame);
    expect(await screen.findByText("We couldn't check your account")).toBeInTheDocument();
    expect(refused()).not.toBeInTheDocument();
  });

  it("marks the open page and says how many wait on the others", async () => {
    useAuthStore.setState({ user: admin, isAuthenticated: true, isLoading: false });
    serve(async () => ({ user: admin }));
    renderWithProviders(frame);
    expect(await screen.findByRole("link", { name: "Disputes 2 waiting" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Money 4 waiting" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", { name: "Overview" })).toBeInTheDocument();
  });
});
