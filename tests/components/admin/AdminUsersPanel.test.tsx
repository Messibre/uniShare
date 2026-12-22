import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/tests/helpers/render";

vi.mock("@/lib/api-client", () => ({ apiClient: vi.fn() }));
vi.mock("next/navigation", () => import("./navigation"));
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
  window.history.replaceState(null, "", "/admin");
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

    await user.click(await screen.findByRole("button", { name: "Verify Abebe Kebede" }));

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

    await user.click(await screen.findByRole("button", { name: "Verify Abebe Kebede" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.type(within(dialog).getByLabelText(/reason/i), "   ");

    expect(within(dialog).getByRole("button", { name: "Verify user" })).toBeDisabled();
    expect(writes()).toEqual([]);
  });

  it("does nothing when the admin cancels", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminUsersPanel />);

    await user.click(await screen.findByRole("button", { name: "Verify Abebe Kebede" }));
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
      await screen.findByRole("button", { name: "Delete Abebe Kebede's account" }),
    );

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Abebe Kebede");
    expect(dialog).toHaveTextContent("abebe@aau.edu.et");
    expect(dialog).toHaveTextContent("Their 2 listings are taken off the site");
    expect(dialog).toHaveTextContent("Their 1 rental and the payments stay");

    await user.click(within(dialog).getByRole("button", { name: "Delete account" }));

    await waitFor(() =>
      expect(writes()).toEqual([["/admin/users/u1", { method: "DELETE" }]]),
    );
  });

  it("stays open with what was typed and the server's reason when it refuses", async () => {
    const user = userEvent.setup();
    vi.mocked(apiClient).mockImplementation(async (path: string) => {
      if (path === "/admin/users") return { users: [abebe], nextCursor: null };
      throw new Error("Another admin changed this user.");
    });
    renderWithProviders(<AdminUsersPanel />);

    await user.click(await screen.findByRole("button", { name: "Verify Abebe Kebede" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.type(within(dialog).getByLabelText(/reason/i), "Checked ID");
    await user.click(within(dialog).getByRole("button", { name: "Verify user" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Another admin changed this user.",
    );
    expect(within(dialog).getByLabelText(/reason/i)).toHaveValue("Checked ID");
  });
});

describe("AdminUsersPanel list", () => {
  const lastParams = () =>
    (vi.mocked(apiClient).mock.calls.filter(([p]) => p === "/admin/users").at(-1)![1] as { params: unknown })
      .params;

  it("says how each person was verified", async () => {
    vi.mocked(apiClient).mockResolvedValue({
      users: [
        abebe,
        {
          ...abebe,
          id: "u2",
          fullName: "Sara Tesfaye",
          isIdVerified: true,
          verification: { label: "Verified (Fayda sandbox)", method: "FAYDA", revoked: false },
        },
      ],
      nextCursor: null,
    });
    renderWithProviders(<AdminUsersPanel />);

    const sara = (await screen.findByText("Sara Tesfaye")).closest("tr")!;
    expect(within(sara).getByText("Verified (Fayda sandbox)")).toBeInTheDocument();
    expect(within(sara).getByRole("button", { name: "Unverify Sara Tesfaye" })).toBeEnabled();
    const row = screen.getByText("Abebe Kebede").closest("tr")!;
    expect(within(row).getByText("Not verified")).toBeInTheDocument();
  });

  it("opens the search and filter in the address, and writes a new search there", async () => {
    window.history.replaceState(null, "", "/admin?q=abebe&status=unverified");
    const user = userEvent.setup();
    renderWithProviders(<AdminUsersPanel />);

    const search = await screen.findByLabelText("Search users");
    expect(search).toHaveValue("abebe");
    expect(lastParams()).toMatchObject({ search: "abebe", isVerified: false });

    await user.clear(search);
    await user.type(search, "sara");
    await waitFor(() => expect(lastParams()).toMatchObject({ search: "sara" }));
    expect(window.location.search).toBe("?q=sara&status=unverified");
  });

  it("never shows a failed load as an empty list", async () => {
    vi.mocked(apiClient).mockRejectedValue(new Error("down"));
    renderWithProviders(<AdminUsersPanel />);
    expect(await screen.findByRole("alert")).toHaveTextContent("The users didn't load");
    expect(screen.queryByText("No users yet")).not.toBeInTheDocument();
  });

  it("offers a way out when nothing matches", async () => {
    window.history.replaceState(null, "", "/admin?q=nobody");
    vi.mocked(apiClient).mockResolvedValue({ users: [], nextCursor: null });
    const user = userEvent.setup();
    renderWithProviders(<AdminUsersPanel />);
    await user.click(await screen.findByRole("button", { name: "Show all users" }));
    expect(window.location.search).toBe("");
  });
});
