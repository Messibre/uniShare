import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/tests/helpers/render";

vi.mock("@/lib/api-client", () => ({ apiClient: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { apiClient } from "@/lib/api-client";
import { AdminUsersPanel } from "@/components/admin/AdminUsersPanel";

const abebe = {
  id: "u1",
  fullName: "Abebe Kebede",
  email: "abebe@aau.edu.et",
  role: "STUDENT",
  isIdVerified: false,
  createdAt: "2026-01-01T00:00:00.000Z",
  _count: { items: 2, rentalsAsRenter: 1 },
};

beforeEach(() => {
  vi.mocked(apiClient).mockImplementation(async (path: string) => {
    if (path === "/admin/users") return { users: [abebe], nextCursor: null };
    return {};
  });
});

function writes() {
  return vi
    .mocked(apiClient)
    .mock.calls.filter(([, options]) => (options as any)?.method);
}

describe("AdminUsersPanel confirm dialogs", () => {
  it("asks before verifying, naming the user", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminUsersPanel />);

    await user.click(await screen.findByRole("button", { name: /^verify$/i }));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Abebe Kebede");
    expect(dialog).toHaveTextContent("abebe@aau.edu.et");
    expect(writes()).toEqual([]);

    await user.type(within(dialog).getByLabelText(/reason/i), "Checked ID in person");
    await user.click(within(dialog).getByRole("button", { name: "Verify user" }));

    await waitFor(() =>
      expect(writes()).toEqual([
        [
          "/admin/users/u1/verify",
          { method: "PATCH", body: { verified: true, reason: "Checked ID in person" } },
        ],
      ]),
    );
  });

  it("will not verify without a reason (FAY-13)", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminUsersPanel />);

    await user.click(await screen.findByRole("button", { name: /^verify$/i }));
    const dialog = await screen.findByRole("alertdialog");
    await user.type(within(dialog).getByLabelText(/reason/i), "   ");

    expect(within(dialog).getByRole("button", { name: "Verify user" })).toBeDisabled();
    expect(writes()).toEqual([]);
  });

  it("does nothing when the admin cancels", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminUsersPanel />);

    await user.click(await screen.findByRole("button", { name: /^verify$/i }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
    expect(writes()).toEqual([]);
  });

  it("says what happens to items and rentals before deleting", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminUsersPanel />);

    await user.click(
      await screen.findByRole("button", { name: "Remove Abebe Kebede" }),
    );

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Abebe Kebede");
    expect(dialog).toHaveTextContent("abebe@aau.edu.et");
    expect(dialog).toHaveTextContent("2 listed items");
    expect(dialog).toHaveTextContent("1 rental");

    await user.click(within(dialog).getByRole("button", { name: "Remove user" }));

    await waitFor(() =>
      expect(writes()).toEqual([["/admin/users/u1", { method: "DELETE" }]]),
    );
  });
});
