import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ default: {} }));

import { rentalTurn, STAGES, type Stage, type Viewer } from "@/components/rentals/turn";
import { movesFor } from "@/components/rentals/moves";
import type { Rental } from "@/lib/hooks/useRentals";
import { actorFor, RENTAL_STATUSES } from "@/lib/rentals/transitions";

const NOW = Date.parse("2099-03-10T09:00:00Z");
const HOUR = 3600_000;
const at = (hours: number) => new Date(NOW + hours * HOUR).toISOString();
const day = (days: number) => new Date(Date.parse("2099-03-10T00:00:00Z") + days * 24 * HOUR).toISOString();

const base: Rental = {
  id: "r1",
  itemId: "i1",
  renterId: "renter_1",
  ownerId: "owner_1",
  startDate: day(3),
  endDate: day(5),
  totalPrice: 450,
  status: "REQUESTED",
  createdAt: at(-1),
  updatedAt: at(-1),
  item: { id: "i1", name: "Camera", category: "Electronics", pricePerDay: 200, deposit: 50, ownerType: "USER" },
  renter: { id: "renter_1", fullName: "Jane Doe", email: "jane@aau.edu.et" },
  owner: { id: "owner_1", fullName: "Abel Tesfaye", email: "abel@aau.edu.et" },
};

const out = { startDate: day(-3), endDate: day(2), handoverAt: at(-72) };
const back = { ...out, status: "RETURN_PENDING" as const };
const RENTALS: Record<Stage, Partial<Rental>> = {
  REQUESTED: {},
  HELD: { status: "AWAITING_PAYMENT", holdExpiresAt: at(5) },
  BOOKED: { status: "CONFIRMED" },
  MEETING: { status: "CONFIRMED", startDate: day(0) },
  ON_RENT: { ...out, status: "ACTIVE" },
  OVERDUE: { ...out, status: "OVERDUE", endDate: day(-1) },
  CHECKING: { ...back, returnedAt: at(-2) },
  SILENT: { ...back, returnedAt: at(-30) },
  SETTLING: { ...back, returnedAt: at(-2), renterCondition: "OK", ownerCondition: "OK", depositOutcome: "FULL_REFUND" },
  DISPUTED: { ...out, status: "DISPUTED" },
  COMPLETED: { ...out, status: "COMPLETED", returnedAt: at(-30) },
  DECLINED: { status: "DECLINED" },
  UNANSWERED: { createdAt: at(-25) },
  UNPAID: { status: "AWAITING_PAYMENT", holdExpiresAt: at(-1) },
  WITHDRAWN: { status: "WITHDRAWN" },
  CANCELLED: { status: "CANCELLED" },
};

const PEOPLE = {
  RENTER: { id: "renter_1", role: "STUDENT" },
  OWNER: { id: "owner_1", role: "STUDENT" },
  PLATFORM: { id: "admin_1", role: "ADMIN" },
  ADMIN: { id: "admin_1", role: "ADMIN" },
} satisfies Record<Viewer, unknown>;
const VIEWERS = Object.keys(PEOPLE) as Viewer[];

function rentalAt(stage: Stage, viewer: Viewer, extra: Partial<Rental> = {}): Rental {
  return {
    ...base,
    ...RENTALS[stage],
    item: { ...base.item!, ownerType: viewer === "PLATFORM" ? "PLATFORM" : "USER" },
    ...extra,
  };
}
const turnAt = (stage: Stage, viewer: Viewer, extra?: Partial<Rental>) =>
  rentalTurn(rentalAt(stage, viewer, extra), PEOPLE[viewer], NOW);

describe("whose turn it is", () => {
  const cells = STAGES.flatMap((stage) => VIEWERS.map((viewer) => [stage, viewer] as const));

  it.each(cells)("%s says something plain to %s", (stage, viewer) => {
    const turn = turnAt(stage, viewer);
    expect(turn.stage).toBe(stage);
    expect(turn.viewer).toBe(viewer);
    const words = `${turn.headline} ${turn.text} ${turn.due?.label ?? ""}`;
    expect(turn.headline).not.toBe("");
    expect(turn.text).not.toBe("");
    // No raw states, no gaps, no words the app doesn't use.
    expect(words).not.toMatch(/undefined|null|NaN|Invalid|[A-Z]{3,}_|lender|borrower|!|—/);
    expect(words).not.toMatch(new RegExp(RENTAL_STATUSES.join("|")));
  });

  it.each(STAGES)("%s reads differently for each viewer", (stage) => {
    const said = VIEWERS.map((viewer) => {
      const { headline, text } = turnAt(stage, viewer);
      return `${headline} ${text}`;
    });
    expect(new Set(said).size).toBe(VIEWERS.length);
  });

  it.each(cells)("%s offers %s only a step the server allows", (stage, viewer) => {
    const rental = rentalAt(stage, viewer);
    const turn = turnAt(stage, viewer);
    if (turn.step?.kind === "move") {
      expect(movesFor(rental, actorFor(rental, PEOPLE[viewer]), turn, NOW)).toContain(turn.step.to);
    }
    if (turn.step?.kind === "pay") expect(viewer).toBe("RENTER");
  });

  it("covers every status in the database", () => {
    const reached = new Set(STAGES.map((stage) => turnAt(stage, "RENTER").status));
    expect([...reached].sort()).toEqual([...RENTAL_STATUSES].sort());
  });

  it("gives the two sides their deadlines", () => {
    expect(turnAt("REQUESTED", "OWNER").due!.at.toISOString()).toBe(at(23));
    expect(turnAt("HELD", "RENTER").due!.at.toISOString()).toBe(at(5));
    expect(turnAt("CHECKING", "OWNER").due!.at.toISOString()).toBe(at(22));
    expect(turnAt("ON_RENT", "RENTER").due!.at.toISOString()).toBe(day(2));
  });

  it("knows whose turn it is", () => {
    expect(turnAt("REQUESTED", "OWNER").whose).toBe("you");
    expect(turnAt("REQUESTED", "RENTER").whose).toBe("owner");
    expect(turnAt("HELD", "OWNER").whose).toBe("renter");
    expect(turnAt("DISPUTED", "RENTER").whose).toBe("admin");
    expect(turnAt("DECLINED", "RENTER").whose).toBeNull();
  });

  it.each(cells)("%s gives %s a deadline whenever it is their turn", (stage, viewer) => {
    const turn = turnAt(stage, viewer);
    if (turn.whose === "you" && stage !== "DISPUTED") expect(turn.due).toBeDefined();
  });

  it("stops asking someone who already answered about the item", () => {
    const answered = turnAt("CHECKING", "RENTER", { renterCondition: "OK" });
    expect(answered.step?.kind).not.toBe("condition");
    expect(answered.whose).not.toBe("you");
    expect(turnAt("CHECKING", "OWNER", { renterCondition: "OK" }).step?.kind).toBe("condition");
  });

  it("says a cancelled paid rental is refunded, and an unpaid one owes nothing", () => {
    const refunds = [
      { id: "f1", amount: 450, reason: "CANCELLED" as const, status: "OWED" as const, sentAt: null, createdAt: at(0) },
    ];
    expect(turnAt("CANCELLED", "RENTER", { refunds }).text).toMatch(/450 ETB goes back to you/);
    expect(
      turnAt("CANCELLED", "RENTER", { refunds: [{ ...refunds[0], status: "SENT" }] }).text,
    ).toMatch(/450 ETB was sent back to you/);
    expect(turnAt("CANCELLED", "RENTER").text).toMatch(/nothing to refund/i);
  });

  it("leaves an open review to the review page", () => {
    const rental = rentalAt("DISPUTED", "ADMIN");
    const turn = turnAt("DISPUTED", "ADMIN");
    expect(turn.step).toMatchObject({ kind: "link", href: "/admin/disputes" });
    expect(movesFor(rental, actorFor(rental, PEOPLE.ADMIN), turn, NOW)).toEqual([]);
  });

  it("asks an admin for UniShare's own answer before the review is decided", () => {
    const item = { ...base.item!, ownerType: "PLATFORM" as const };
    const returned = { item, returnedAt: at(-2), renterCondition: "PROBLEM" as const };
    expect(turnAt("DISPUTED", "PLATFORM", returned).step?.kind).toBe("condition");
    expect(turnAt("DISPUTED", "PLATFORM", { ...returned, ownerCondition: "OK" }).step).toMatchObject({
      href: "/admin/disputes",
    });
  });

  it("uses full names when both sides share a first name", () => {
    const owner = { ...base.owner!, fullName: "Jane Alemu" };
    const { headline, text } = turnAt("HELD", "OWNER", { owner });
    expect(`${headline} ${text}`).toContain("Jane Doe");
  });

  it("treats UniShare's admins as the owner of its own items only", () => {
    expect(turnAt("REQUESTED", "PLATFORM").step).toEqual({ kind: "move", to: "AWAITING_PAYMENT" });
    expect(turnAt("REQUESTED", "ADMIN").step).toBeUndefined();
  });
});
