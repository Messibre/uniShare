import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { History } from "@/components/rentals/History";
import type { Rental } from "@/lib/hooks/useRentals";

const log = (id: number, oldStatus: string | null, newStatus: string, actorId: string | null, note: string | null) => ({
  id: String(id),
  oldStatus,
  newStatus,
  actorId,
  note,
  createdAt: `2026-12-0${id}T09:00:00.000Z`,
});

describe("the rental's history", () => {
  it("tells what happened in words, newest first, without stock notes or raw states", () => {
    const rental = {
      renterId: "renter_1",
      ownerId: "owner_1",
      renter: { id: "renter_1", fullName: "Jane Doe", email: "" },
      owner: { id: "owner_1", fullName: "Abel Tesfaye", email: "" },
      statusLogs: [
        log(1, null, "REQUESTED", "renter_1", "Rental requested"),
        log(2, "CONFIRMED", "ACTIVE", "owner_1", "Status changed from CONFIRMED to ACTIVE"),
        log(3, "CONFIRMED", "CONFIRMED", "owner_1", "Rescheduled from 2026-12-22 to 2027-01-26."),
        log(4, "RETURN_PENDING", "RETURN_PENDING", "renter_1", "Renter confirmed the condition: OK"),
        log(5, "DISPUTED", "RETURN_PENDING", "admin_1", "Give part of the deposit to the lender. Worn before."),
      ],
    } as unknown as Rental;
    const { container } = render(<History rental={rental} viewer="RENTER" />);
    // The latest three, and the rest on request.
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Show all 5" }));
    const rows = screen.getAllByRole("listitem").map((row) => row.textContent);
    expect(rows[0]).toMatch(/Admin decision by an admin.*to the owner\. Worn before/);
    expect(rows[1]).toMatch(/by you.*The item is fine/);
    expect(rows[2]).toMatch(/Days moved by Abel.*22 Dec 2026 to 26 Jan 2027/);
    expect(rows[4]).toMatch(/Request sent by you$/);
    expect(container).not.toHaveTextContent(/[A-Z]{4,}|lender|Status changed/);
  });
});
