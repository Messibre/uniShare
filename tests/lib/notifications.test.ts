import { describe, it, expect, vi, beforeEach } from "vitest";

// An in-memory stand-in for the tables notify touches. notifications keeps
// dedupeKey unique the way the database does.
type Row = { userId: string; type: string; rentalId: string | null; dedupeKey: string };
const { db, tx } = vi.hoisted(() => {
  const db = {
    notifications: [] as Row[],
    rental: null as null | {
      id: string;
      renterId: string;
      ownerId: string;
      item: { ownerType: "PLATFORM" | "USER" };
    },
    logs: [] as { rentalId: string; newStatus: string }[],
    admins: [] as { id: string }[],
    holds: [] as { id: string; renterId: string }[],
  };

  const tx = {
    notification: {
      createMany: vi.fn(async ({ data, skipDuplicates }: { data: Row[]; skipDuplicates: boolean }) => {
        let count = 0;
        for (const row of data) {
          if (db.notifications.some((n) => n.dedupeKey === row.dedupeKey)) {
            if (!skipDuplicates) throw new Error("unique violation");
            continue;
          }
          db.notifications.push({ ...row, rentalId: row.rentalId ?? null });
          count += 1;
        }
        return { count };
      }),
    },
    rental: {
      findUnique: vi.fn(async () => db.rental),
      findMany: vi.fn(async (_args: unknown) => db.holds),
    },
    rentalStatusLog: {
      count: vi.fn(
        async ({ where }: { where: { rentalId: string; newStatus: string } }) =>
          db.logs.filter((l) => l.rentalId === where.rentalId && l.newStatus === where.newStatus)
            .length,
      ),
    },
    endUser: { findMany: vi.fn(async () => db.admins) },
  };
  return { db, tx };
});

vi.mock("@/lib/prisma", () => ({ default: tx }));

import {
  notificationsForTransition,
  notify,
  notifyExpiringHolds,
  notifyTransition,
  HOLD_REMINDER_MS,
} from "@/lib/notifications";

const userRental = {
  id: "r1",
  renterId: "renter",
  ownerId: "owner",
  item: { ownerType: "USER" as const },
};

/** Moves the fake rental into `to`, as transitionRental's log line does. */
function enter(to: string) {
  db.logs.push({ rentalId: "r1", newStatus: to });
}

const sent = () => db.notifications.map((n) => `${n.userId}:${n.type}`).sort();

beforeEach(() => {
  db.notifications = [];
  db.rental = { ...userRental };
  db.logs = [];
  db.admins = [{ id: "admin-a" }, { id: "admin-b" }];
  db.holds = [];
});

describe("notificationsForTransition", () => {
  it.each([
    ["REQUESTED", [{ to: "OWNER", type: "REQUEST_RECEIVED" }]],
    ["AWAITING_PAYMENT", [{ to: "RENTER", type: "REQUEST_APPROVED" }]],
    ["DECLINED", [{ to: "RENTER", type: "REQUEST_DECLINED" }]],
    ["EXPIRED", [{ to: "RENTER", type: "REQUEST_EXPIRED" }]],
  ] as const)("tells one side when a rental becomes %s", (status, expected) => {
    expect(notificationsForTransition(userRental, status)).toEqual(expected);
  });

  it.each([
    ["CONFIRMED", "BOOKING_CONFIRMED"],
    ["ACTIVE", "HANDED_OVER"],
    ["RETURN_PENDING", "RETURN_STARTED"],
    ["COMPLETED", "RENTAL_COMPLETED"],
    ["CANCELLED", "RENTAL_CANCELLED"],
  ] as const)("tells both sides when a rental becomes %s", (status, type) => {
    expect(notificationsForTransition(userRental, status)).toEqual([
      { to: "RENTER", type },
      { to: "OWNER", type },
    ]);
  });

  it("tells both sides and the admins about a dispute", () => {
    expect(notificationsForTransition(userRental, "DISPUTED")).toEqual([
      { to: "RENTER", type: "DISPUTE_OPENED" },
      { to: "OWNER", type: "DISPUTE_OPENED" },
      { to: "ADMINS", type: "DISPUTE_OPENED" },
    ]);
  });

  it("tells the admins about a request for a platform item", () => {
    const platform = { ...userRental, item: { ownerType: "PLATFORM" as const } };
    expect(notificationsForTransition(platform, "REQUESTED")).toEqual([
      { to: "OWNER", type: "REQUEST_RECEIVED" },
      { to: "ADMINS", type: "REQUEST_RECEIVED" },
    ]);
  });

  it.each(["WITHDRAWN", "OVERDUE"] as const)("tells no one about %s", (status) => {
    expect(notificationsForTransition(userRental, status)).toEqual([]);
  });
});

describe("notifyTransition", () => {
  it("notifies the owner of a new request, linked to the rental", async () => {
    enter("REQUESTED");
    await notifyTransition(tx as any, { rentalId: "r1", to: "REQUESTED", actorId: "renter" });
    expect(db.notifications).toEqual([
      expect.objectContaining({ userId: "owner", type: "REQUEST_RECEIVED", rentalId: "r1" }),
    ]);
  });

  it("does not notify the person who made the change", async () => {
    enter("CANCELLED");
    await notifyTransition(tx as any, { rentalId: "r1", to: "CANCELLED", actorId: "owner" });
    expect(sent()).toEqual(["renter:RENTAL_CANCELLED"]);
  });

  it("notifies every admin once about a platform request, the recorded owner included", async () => {
    db.rental = { ...userRental, ownerId: "admin-a", item: { ownerType: "PLATFORM" } };
    enter("REQUESTED");
    await notifyTransition(tx as any, { rentalId: "r1", to: "REQUESTED", actorId: "renter" });
    expect(sent()).toEqual(["admin-a:REQUEST_RECEIVED", "admin-b:REQUEST_RECEIVED"]);
  });

  it("notifies once when the same transition is notified again", async () => {
    enter("CONFIRMED");
    await notifyTransition(tx as any, { rentalId: "r1", to: "CONFIRMED" });
    await notifyTransition(tx as any, { rentalId: "r1", to: "CONFIRMED" });
    expect(sent()).toEqual(["owner:BOOKING_CONFIRMED", "renter:BOOKING_CONFIRMED"]);
  });

  it("notifies again when the rental enters the same state a second time", async () => {
    enter("DISPUTED");
    await notifyTransition(tx as any, { rentalId: "r1", to: "DISPUTED", actorId: "renter" });
    enter("RETURN_PENDING");
    enter("DISPUTED");
    await notifyTransition(tx as any, { rentalId: "r1", to: "DISPUTED", actorId: "renter" });
    expect(sent()).toEqual([
      "admin-a:DISPUTE_OPENED",
      "admin-a:DISPUTE_OPENED",
      "admin-b:DISPUTE_OPENED",
      "admin-b:DISPUTE_OPENED",
      "owner:DISPUTE_OPENED",
      "owner:DISPUTE_OPENED",
    ]);
  });

  it("asks for admins only when the notification is for them", async () => {
    enter("ACTIVE");
    await notifyTransition(tx as any, { rentalId: "r1", to: "ACTIVE", actorId: "owner" });
    expect(tx.endUser.findMany).not.toHaveBeenCalled();
  });

  it("writes nothing for a state that notifies no one", async () => {
    enter("WITHDRAWN");
    await notifyTransition(tx as any, { rentalId: "r1", to: "WITHDRAWN", actorId: "renter" });
    expect(tx.rental.findUnique).not.toHaveBeenCalled();
    expect(db.notifications).toEqual([]);
  });
});

describe("notify", () => {
  it("skips a row whose dedupe key exists instead of failing the transaction", async () => {
    const row = { userId: "u1", type: "HOLD_EXPIRING" as const, rentalId: "r1", dedupeKey: "k" };
    await notify(tx as any, row);
    await notify(tx as any, row);
    expect(db.notifications).toHaveLength(1);
  });
});

describe("notifyExpiringHolds", () => {
  const now = new Date("2026-12-21T10:00:00Z");

  it("looks for unpaid holds that end within two hours", async () => {
    await notifyExpiringHolds({ now });
    const { where } = tx.rental.findMany.mock.calls[0][0] as any;
    expect(where).toMatchObject({
      status: "AWAITING_PAYMENT",
      deletedAt: null,
      holdExpiresAt: { gt: now, lte: new Date(now.getTime() + HOLD_REMINDER_MS) },
    });
    expect(HOLD_REMINDER_MS).toBe(2 * 60 * 60 * 1000);
  });

  it("reminds each renter once, however often the job runs", async () => {
    db.holds = [
      { id: "r1", renterId: "renter" },
      { id: "r2", renterId: "other" },
    ];
    expect(await notifyExpiringHolds({ now })).toBe(2);
    expect(await notifyExpiringHolds({ now })).toBe(0);
    expect(db.notifications).toEqual([
      expect.objectContaining({ userId: "renter", type: "HOLD_EXPIRING", rentalId: "r1" }),
      expect.objectContaining({ userId: "other", type: "HOLD_EXPIRING", rentalId: "r2" }),
    ]);
  });
});
