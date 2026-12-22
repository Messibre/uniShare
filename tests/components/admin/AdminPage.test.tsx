import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "@/tests/helpers/render";
import { useAuthStore } from "@/lib/stores/auth-store";

vi.mock("@/lib/api-client", () => ({ apiClient: vi.fn() }));
vi.mock("next/navigation", () => import("./navigation"));

import { apiClient } from "@/lib/api-client";
import AdminLayout from "@/app/(dashboard)/admin/layout";
import AdminPage from "@/app/(dashboard)/admin/page";

const page = (
  <AdminLayout>
    <AdminPage />
  </AdminLayout>
);

const stats = {
  totalUsers: 2,
  totalRentals: 0,
  totalItems: 5,
  curatedItems: 5,
  pendingRentals: 0,
  platformItems: 1,
};

const student = {
  id: "u1",
  fullName: "Abebe Kebede",
  email: "abebe@aau.edu.et",
  role: "STUDENT",
  isIdVerified: false,
  createdAt: "2026-01-01T00:00:00.000Z",
  _count: { items: 2, rentalsAsRenter: 1 },
};

function serve(readOnly: boolean) {
  vi.mocked(apiClient).mockImplementation(async (path: string) => {
    if (path === "/auth/me") return { user: useAuthStore.getState().user };
    if (path === "/admin") return { stats, readOnly };
    if (path === "/admin/users") {
      return {
        users: [student],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      };
    }
    return {};
  });
}

beforeEach(() => {
  useAuthStore.setState({
    user: {
      id: "a1",
      fullName: "Admin",
      email: "admin@unishare.test",
      role: "ADMIN",
      isIdVerified: true,
    },
    isAuthenticated: true,
    isLoading: false,
  });
});

describe("Admin page in read-only demo mode", () => {
  it("tells a demo admin it is read-only and turns off user actions", async () => {
    serve(true);
    renderWithProviders(page);

    expect(
      await screen.findByText("Read-only demo"),
    ).toBeInTheDocument();
    await screen.findByText("Abebe Kebede");
    expect(screen.getByRole("button", { name: "Verify Abebe Kebede" })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Delete Abebe Kebede's account" }),
    ).toBeDisabled();
  });

  it("shows no banner to a real admin and leaves actions on", async () => {
    serve(false);
    renderWithProviders(page);

    await screen.findByText("Abebe Kebede");
    expect(
      screen.queryByText("Read-only demo"),
    ).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Verify Abebe Kebede" })).toBeEnabled(),
    );
  });
});
