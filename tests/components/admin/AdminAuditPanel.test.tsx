import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/tests/helpers/render";

vi.mock("@/lib/api-client", () => ({ apiClient: vi.fn() }));

import { apiClient } from "@/lib/api-client";
import { AdminAuditPanel } from "@/components/admin/AdminAuditPanel";

describe("AdminAuditPanel", () => {
  it("lists who changed what", async () => {
    vi.mocked(apiClient).mockResolvedValue({
      entries: [
        {
          id: "a1",
          action: "ITEM_CREATE",
          targetType: "ITEM",
          targetId: "i1",
          before: null,
          after: { name: "Casio fx-991" },
          createdAt: "2026-12-14T10:00:00.000Z",
          admin: { fullName: "Sara Admin", email: "sara@unishare.test" },
        },
        {
          id: "a2",
          action: "USER_UNVERIFY",
          targetType: "USER",
          targetId: "u9",
          before: { isIdVerified: true },
          after: { isIdVerified: false },
          createdAt: "2026-12-14T09:00:00.000Z",
          admin: { fullName: "Sara Admin", email: "sara@unishare.test" },
        },
      ],
    });

    renderWithProviders(<AdminAuditPanel />);

    expect(await screen.findByText("Created a platform item")).toBeInTheDocument();
    expect(screen.getByText("Item: Casio fx-991")).toBeInTheDocument();
    expect(screen.getByText("Unverified a user")).toBeInTheDocument();
    expect(screen.getByText("User u9")).toBeInTheDocument();
    expect(apiClient).toHaveBeenCalledWith("/admin/audit");
  });

  it("says so when there are no changes yet", async () => {
    vi.mocked(apiClient).mockResolvedValue({ entries: [] });
    renderWithProviders(<AdminAuditPanel />);
    expect(await screen.findByText("No admin changes yet.")).toBeInTheDocument();
  });
});
