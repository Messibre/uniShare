import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  actionsFor,
  actorFor,
  BLOCKING_STATUSES,
  canTransition,
  holdExpiry,
  HOLD_MS,
  isPastDeadline,
  RENTAL_STATUSES,
  REQUEST_RESPONSE_MS,
  respondBy,
  type Actor,
} from "@/lib/rentals/transitions";

const ACTORS: Actor[] = ["RENTER", "OWNER", "ADMIN", "SYSTEM"];

// Written out independently of TRANSITIONS: every allowed move, as
// "FROM -> TO by ACTOR". Anything not here must be refused.
const ALLOWED = new Set([
  "REQUESTED -> AWAITING_PAYMENT by OWNER",
  "REQUESTED -> DECLINED by OWNER",
  "REQUESTED -> DECLINED by ADMIN",
  "REQUESTED -> WITHDRAWN by RENTER",
  "REQUESTED -> EXPIRED by SYSTEM",
  "AWAITING_PAYMENT -> CONFIRMED by SYSTEM",
  "AWAITING_PAYMENT -> WITHDRAWN by RENTER",
  "AWAITING_PAYMENT -> CANCELLED by OWNER",
  "AWAITING_PAYMENT -> CANCELLED by ADMIN",
  "AWAITING_PAYMENT -> EXPIRED by SYSTEM",
  "CONFIRMED -> ACTIVE by OWNER",
  "CONFIRMED -> ACTIVE by ADMIN",
  "CONFIRMED -> CANCELLED by RENTER",
  "CONFIRMED -> CANCELLED by OWNER",
  "CONFIRMED -> CANCELLED by ADMIN",
  "CONFIRMED -> DISPUTED by RENTER",
  "CONFIRMED -> DISPUTED by OWNER",
  "ACTIVE -> RETURN_PENDING by RENTER",
  "ACTIVE -> RETURN_PENDING by OWNER",
  "ACTIVE -> RETURN_PENDING by ADMIN",
  "ACTIVE -> OVERDUE by SYSTEM",
  "ACTIVE -> DISPUTED by RENTER",
  "ACTIVE -> DISPUTED by OWNER",
  "OVERDUE -> RETURN_PENDING by RENTER",
  "OVERDUE -> RETURN_PENDING by OWNER",
  "OVERDUE -> RETURN_PENDING by ADMIN",
  "OVERDUE -> DISPUTED by OWNER",
  "OVERDUE -> DISPUTED by ADMIN",
  "RETURN_PENDING -> COMPLETED by SYSTEM",
  "RETURN_PENDING -> COMPLETED by ADMIN",
  "RETURN_PENDING -> DISPUTED by RENTER",
  "RETURN_PENDING -> DISPUTED by OWNER",
  "RETURN_PENDING -> DISPUTED by SYSTEM",
  "DISPUTED -> ACTIVE by ADMIN",
  "DISPUTED -> RETURN_PENDING by ADMIN",
  "DISPUTED -> COMPLETED by ADMIN",
  "DISPUTED -> CANCELLED by ADMIN",
]);

const every = RENTAL_STATUSES.flatMap((from) =>
  RENTAL_STATUSES.flatMap((to) => ACTORS.map((actor) => ({ from, to, actor }))),
);

describe("rental transition table", () => {
  it.each(every.filter(({ from, to, actor }) => ALLOWED.has(`${from} -> ${to} by ${actor}`)))(
    "allows $from -> $to by $actor",
    ({ from, to, actor }) => {
      expect(canTransition(from, to, actor)).toBe(true);
    },
  );

  it("refuses every other move", () => {
    const refusedButAllowed = every
      .filter(({ from, to, actor }) => !ALLOWED.has(`${from} -> ${to} by ${actor}`))
      .filter(({ from, to, actor }) => canTransition(from, to, actor))
      .map(({ from, to, actor }) => `${from} -> ${to} by ${actor}`);
    expect(refusedButAllowed).toEqual([]);
    // 12 states x 12 states x 4 actors, all but the allowed ones.
    expect(every.length - ALLOWED.size).toBe(576 - 37);
  });

  it.each(["COMPLETED", "DECLINED", "EXPIRED", "WITHDRAWN", "CANCELLED"] as const)(
    "%s is final",
    (from) => {
      expect(every.some((t) => t.from === from && canTransition(t.from, t.to, t.actor))).toBe(false);
    },
  );

  it("offers each side only its own buttons", () => {
    expect(actionsFor("REQUESTED", "OWNER")).toEqual(["AWAITING_PAYMENT", "DECLINED"]);
    expect(actionsFor("REQUESTED", "RENTER")).toEqual(["WITHDRAWN"]);
    expect(actionsFor("AWAITING_PAYMENT", "RENTER")).toEqual(["WITHDRAWN"]);
    expect(actionsFor("AWAITING_PAYMENT", "OWNER")).toEqual(["CANCELLED"]);
    expect(actionsFor("CONFIRMED", "RENTER")).toEqual(["CANCELLED"]);
    expect(actionsFor("CONFIRMED", "OWNER")).toEqual(["ACTIVE", "CANCELLED"]);
    expect(actionsFor("ACTIVE", "OWNER")).toEqual(["RETURN_PENDING"]);
    expect(actionsFor("COMPLETED", "ADMIN")).toEqual([]);
    expect(actionsFor("REQUESTED", null)).toEqual([]);
  });
});

describe("actorFor", () => {
  const rental = { renterId: "r", ownerId: "o", item: { ownerType: "USER" } };
  const platform = { renterId: "r", ownerId: "admin_1", item: { ownerType: "PLATFORM" } };

  it("names the renter, the owner, an admin and a stranger", () => {
    expect(actorFor(rental, { id: "r", role: "STUDENT" })).toBe("RENTER");
    expect(actorFor(rental, { id: "o", role: "STUDENT" })).toBe("OWNER");
    expect(actorFor(rental, { id: "a", role: "ADMIN" })).toBe("ADMIN");
    expect(actorFor(rental, { id: "x", role: "STUDENT" })).toBeNull();
    expect(actorFor(rental, null)).toBeNull();
  });

  it("lets any admin answer for a platform item (B4)", () => {
    expect(actorFor(platform, { id: "admin_2", role: "ADMIN" })).toBe("OWNER");
  });

  it("never lets an admin approve their own request", () => {
    expect(actorFor({ ...platform, renterId: "admin_2" }, { id: "admin_2", role: "ADMIN" })).toBe(
      "RENTER",
    );
  });
});

describe("deadlines", () => {
  const created = new Date("2026-12-18T08:00:00Z");

  it("gives the owner 24 hours and the renter 10 hours", () => {
    expect(REQUEST_RESPONSE_MS).toBe(24 * 3600_000);
    expect(HOLD_MS).toBe(10 * 3600_000);
    expect(respondBy(created).toISOString()).toBe("2026-12-19T08:00:00.000Z");
  });

  it("ends a hold at the start date when that comes first", () => {
    const now = new Date("2026-12-18T20:00:00Z");
    expect(holdExpiry(now, new Date("2026-12-25T00:00:00Z")).toISOString()).toBe(
      "2026-12-19T06:00:00.000Z",
    );
    expect(holdExpiry(now, new Date("2026-12-19T00:00:00Z")).toISOString()).toBe(
      "2026-12-19T00:00:00.000Z",
    );
  });

  it("treats a request or hold past its time as expired, before any job runs", () => {
    const now = new Date("2026-12-19T08:00:00Z");
    expect(isPastDeadline({ status: "REQUESTED", createdAt: created }, now)).toBe(true);
    expect(isPastDeadline({ status: "REQUESTED", createdAt: created }, now.getTime() - 1)).toBe(false);
    const hold = { status: "AWAITING_PAYMENT" as const, createdAt: created, holdExpiresAt: now };
    expect(isPastDeadline(hold, now)).toBe(true);
    expect(isPastDeadline(hold, now.getTime() - 1)).toBe(false);
    expect(isPastDeadline({ ...hold, holdExpiresAt: null }, now)).toBe(true);
    expect(isPastDeadline({ status: "CONFIRMED", createdAt: created }, now)).toBe(false);
  });
});

describe("rentals_no_overlap", () => {
  const sql = readFileSync(
    "prisma/migrations/20261218130000_rental_requests_and_holds/migration.sql",
    "utf8",
  );
  const constraint = sql.slice(sql.indexOf('ADD CONSTRAINT "rentals_no_overlap"'));

  it("covers exactly the states the availability check treats as blocking", () => {
    const list = /status IN \(([^)]*)\)/.exec(constraint)![1];
    const states = list.split(",").map((s) => s.trim().replace(/'/g, ""));
    expect(states).toEqual([...BLOCKING_STATUSES]);
  });

  it("ignores rentals whose item came back and deleted rentals", () => {
    expect(constraint).toContain('"returnedAt" IS NULL');
    expect(constraint).toContain('"deletedAt" IS NULL');
  });
});
