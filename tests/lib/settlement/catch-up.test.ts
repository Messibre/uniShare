import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", async () => {
  const { fake } = await import("../rentals/fake-instance");
  return { default: fake.db };
});

import { fake } from "../rentals/fake-instance";
import { settleReadyRentals } from "@/lib/settlement/settle";

const rental = (id: string, depositOutcome: string | null) => ({
  id,
  itemId: "item_1",
  renterId: "renter_a",
  ownerId: "owner_1",
  status: "RETURN_PENDING",
  depositOutcome,
  depositToLender: depositOutcome ? 0 : null,
  deletedAt: null,
});

beforeEach(() => {
  fake.reset();
  fake.state.items.push({ id: "item_1", status: "AVAILABLE", ownerType: "USER" });
  fake.state.ledger.push({
    rentalId: "r1",
    paymentId: "pay_1",
    type: "RENT_RECEIVED",
    amount: 100,
    party: "BORROWER",
    partyUserId: "renter_a",
    idempotencyKey: "RENT_RECEIVED:pay_1",
  });
});

describe("the cron catch-up", () => {
  it("completes every rental that only waits for completion, once", async () => {
    fake.state.rentals.push(rental("r1", "FULL_REFUND"), rental("r2", null));
    expect(await settleReadyRentals()).toBe(1);
    expect(fake.state.rentals.map((r) => r.status)).toEqual(["COMPLETED", "RETURN_PENDING"]);
    expect(fake.state.ledger.map((e) => e.type)).toEqual(["RENT_RECEIVED", "COMMISSION", "LENDER_EARNING"]);
    expect(await settleReadyRentals()).toBe(0);
  });
});
