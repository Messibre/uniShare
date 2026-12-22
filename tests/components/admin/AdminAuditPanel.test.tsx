import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/tests/helpers/render";

vi.mock("@/lib/api-client", () => ({ apiClient: vi.fn() }));
vi.mock("next/navigation", () => import("./navigation"));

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
          target: { label: "Casio fx-991", href: "/items/i1" },
          createdAt: "2026-12-14T10:00:00.000Z",
          admin: { fullName: "Sara Admin", email: "sara@unishare.test" },
        },
        {
          target: { label: "Abebe Kebede" },
          id: "a2",
          action: "USER_UNVERIFY",
          targetType: "USER",
          targetId: "u9",
          before: { isIdVerified: true },
          after: { isIdVerified: false, reason: "The ID was not theirs" },
          createdAt: "2026-12-14T09:00:00.000Z",
          admin: { fullName: "Sara Admin", email: "sara@unishare.test" },
        },
        {
          id: "a3",
          action: "REFUND_SEND",
          targetType: "REFUND",
          targetId: "rf1",
          before: { status: "OWED" },
          after: { status: "SENT", reference: "TB-55", amount: 700 },
          createdAt: "2026-12-13T09:00:00.000Z",
          admin: { fullName: "Sara Admin", email: "sara@unishare.test" },
          target: { label: "Rahel", href: "/rentals/r1" },
        },
      ],
      nextCursor: null,
    });

    renderWithProviders(<AdminAuditPanel />);

    expect(await screen.findByRole("link", { name: "Casio fx-991" })).toHaveAttribute(
      "href",
      "/items/i1",
    );
    const changes = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(changes).toEqual([
      expect.stringContaining("Sara Admin listed Casio fx-991"),
      expect.stringContaining(
        "Sara Admin removed the verification of Abebe KebedeReason: The ID was not theirs",
      ),
      expect.stringContaining("Sara Admin marked 700 ETB sent back to RahelReference TB-55"),
    ]);
    expect(screen.getByRole("heading", { name: "14 Dec 2026" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "13 Dec 2026" })).toBeInTheDocument();
    expect(apiClient).toHaveBeenCalledWith("/admin/audit", expect.anything());
  });

  it("says so when there are no changes yet", async () => {
    vi.mocked(apiClient).mockResolvedValue({ entries: [], nextCursor: null });
    renderWithProviders(<AdminAuditPanel />);
    expect(await screen.findByText("No admin changes yet")).toBeInTheDocument();
  });
});
