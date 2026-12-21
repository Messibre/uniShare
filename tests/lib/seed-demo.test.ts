import { describe, it, expect } from "vitest";
import demo from "@/prisma/demo-items.json";
import { isCampusId } from "@/lib/campuses";
import { balancesOf } from "@/lib/ledger";
import {
  assertSafeToRun,
  cloudNameFrom,
  demoOwners,
  demoRentals,
  toItemRecord,
} from "@/prisma/seed-demo";

const userItem = demo.items.find((i) => i.owner === "demo-student-1")!;
const platformItem = demo.items.find((i) => i.owner === "platform")!;

describe("assertSafeToRun()", () => {
  it("refuses to run in production without the confirm flag", () => {
    expect(() => assertSafeToRun("production", [])).toThrow(
      /--confirm-production/,
    );
  });

  it("runs in production when the flag is passed", () => {
    expect(() =>
      assertSafeToRun("production", ["--confirm-production"]),
    ).not.toThrow();
  });

  it("runs in development", () => {
    expect(() => assertSafeToRun("development", [])).not.toThrow();
  });
});

describe("cloudNameFrom()", () => {
  it("reads the cloud name from CLOUDINARY_URL", () => {
    expect(cloudNameFrom("cloudinary://key:secret@my-cloud")).toBe("my-cloud");
  });

  it("throws when the URL is missing or malformed", () => {
    expect(() => cloudNameFrom(undefined)).toThrow(/CLOUDINARY_URL/);
    expect(() => cloudNameFrom("https://example.com")).toThrow(/CLOUDINARY_URL/);
  });

  it("refuses a cloud name fused with the next env line", () => {
    expect(() => cloudNameFrom("cloudinary://key:secret@mycloudDATABASE_SSL=true")).toThrow(
      /CLOUDINARY_URL/,
    );
  });
});

describe("toItemRecord()", () => {
  it("builds the Cloudinary URL from the public id", () => {
    const record = toItemRecord(userItem, "my-cloud");
    expect(record.imageUrl).toBe(
      `https://res.cloudinary.com/my-cloud/image/upload/f_auto,q_auto,w_1200/${userItem.cloudinaryPublicId}`,
    );
  });

  it("keeps the deterministic id and marks the item as curated demo data", () => {
    const record = toItemRecord(userItem, "my-cloud");
    expect(record.id).toBe(userItem.id);
    expect(record.isDemo).toBe(true);
    expect(record.isSynthetic).toBe(false);
  });

  it("ranks featured items first", () => {
    const featured = demo.items.find((i) => i.isFeatured)!;
    const other = demo.items.find((i) => !i.isFeatured)!;
    expect(toItemRecord(featured, "c").sortRank).toBe(0);
    expect(toItemRecord(other, "c").sortRank).toBe(1);
  });

  it("links a student's item to its owner and leaves platform items unowned", () => {
    expect(toItemRecord(userItem, "c")).toMatchObject({
      ownerType: "USER",
      ownerId: "demo-student-1",
    });
    expect(toItemRecord(platformItem, "c")).toMatchObject({
      ownerType: "PLATFORM",
      ownerId: null,
    });
  });

  it("gives every item, the platform's included, a campus and a meeting point", () => {
    for (const item of demo.items) {
      const record = toItemRecord(item, "c");
      expect(isCampusId(record.campusId), item.id).toBe(true);
      expect(record.meetingPoint, item.id).toMatch(/\w/);
    }
  });

  it("rejects a category the app does not offer", () => {
    expect(() =>
      toItemRecord({ ...userItem, category: "Weapons" }, "c"),
    ).toThrow(/category/);
  });
});

describe("demoOwners()", () => {
  it("returns each demo student once, verified, and never the platform", () => {
    const owners = demoOwners(demo.items);
    expect(owners.map((o) => o.id)).toEqual([
      "demo-student-1",
      "demo-student-2",
      "demo-student-3",
      "demo-student-4",
    ]);
    expect(owners.every((o) => o.isIdVerified)).toBe(true);
    expect(new Set(owners.map((o) => o.email)).size).toBe(4);
  });

  it("records the demo students as verified by an admin, each at a campus (V3)", () => {
    for (const owner of demoOwners(demo.items)) {
      expect(owner.verificationMethod).toBe("ADMIN_MANUAL");
      expect(isCampusId(owner.campusId)).toBe(true);
    }
  });

  it("puts each student's items at that student's campus", () => {
    const campusOf = new Map(demoOwners(demo.items).map((o) => [o.id, o.campusId]));
    expect(toItemRecord(userItem, "c").campusId).toBe(campusOf.get("demo-student-1"));
  });
});

describe("demoRentals()", () => {
  const now = new Date("2026-12-15T09:00:00.000Z");
  const rentals = demoRentals(demo.items, now);
  const itemById = new Map(demo.items.map((i) => [i.id, i]));
  const DAY = 24 * 60 * 60 * 1000;

  const inState = (status: string) => rentals.find((r) => r.status === status)!;

  it("seeds one rental in each state the dashboard shows", () => {
    expect(rentals.map((r) => r.status).sort()).toEqual([
      "AWAITING_PAYMENT",
      "COMPLETED",
      "CONFIRMED",
      "REQUESTED",
    ]);
  });

  it("holds the approved request's dates until a time still ahead, before it starts", () => {
    const held = inState("AWAITING_PAYMENT");
    expect(held.holdExpiresAt!.getTime()).toBeGreaterThan(now.getTime());
    expect(held.holdExpiresAt!.getTime()).toBeLessThanOrEqual(held.startDate.getTime());
    for (const r of rentals.filter((r) => r !== held)) expect(r.holdExpiresAt).toBeNull();
  });

  it("splits each payment into rent and deposit, as checkout does (F1)", () => {
    for (const r of rentals.filter((r) => r.payment)) {
      const item = itemById.get(r.itemId)!;
      expect(r.payment!.depositAmount).toBe(item.deposit);
      expect(r.payment!.rentAmount + r.payment!.depositAmount).toBe(r.payment!.amount);
    }
  });

  it("records the confirmed booking's rent and deposit as received in the ledger", () => {
    const confirmed = inState("CONFIRMED");
    expect(confirmed.ledger.map((e) => e.type).sort()).toEqual(["DEPOSIT_RECEIVED", "RENT_RECEIVED"]);
    for (const entry of confirmed.ledger) {
      expect(entry).toMatchObject({
        rentalId: confirmed.id,
        paymentId: confirmed.payment!.id,
        party: { role: "BORROWER", userId: confirmed.renterId },
      });
    }
    expect(balancesOf(confirmed.ledger)).toMatchObject({
      rentHeld: confirmed.payment!.rentAmount,
      depositHeld: confirmed.payment!.depositAmount,
    });
    expect(new Set(confirmed.ledger.map((e) => e.idempotencyKey)).size).toBe(2);
  });

  it("records the completed rental's handover, return and agreed condition", () => {
    expect(inState("COMPLETED")).toMatchObject({
      handoverAt: inState("COMPLETED").startDate,
      returnedAt: inState("COMPLETED").endDate,
      renterCondition: "OK",
      ownerCondition: "OK",
      depositOutcome: "FULL_REFUND",
    });
  });

  it("books a student's item for a different demo student", () => {
    for (const r of rentals) {
      const item = itemById.get(r.itemId)!;
      expect(item.owner).toMatch(/^demo-student-/);
      expect(r.ownerId).toBe(item.owner);
      expect(r.renterId).toMatch(/^demo-student-/);
      expect(r.renterId).not.toBe(r.ownerId);
    }
  });

  it("prices each rental the way the booking API does", () => {
    for (const r of rentals) {
      const item = itemById.get(r.itemId)!;
      const days = Math.ceil((r.endDate.getTime() - r.startDate.getTime()) / DAY);
      expect(r.totalPrice).toBe(days * item.pricePerDay + item.deposit);
    }
  });

  it("puts the completed rental in the past and the others ahead", () => {
    for (const r of rentals) {
      if (r.status === "COMPLETED") expect(r.endDate.getTime()).toBeLessThan(now.getTime());
      else expect(r.startDate.getTime()).toBeGreaterThan(now.getTime());
    }
  });

  it("records a successful payment only for the paid rentals", () => {
    for (const r of rentals) {
      if (r.status === "REQUESTED" || r.status === "AWAITING_PAYMENT") expect(r.payment).toBeNull();
      else {
        expect(r.payment).toMatchObject({ status: "SUCCESS", amount: r.totalPrice });
        expect(r.payment!.EndUserId).toBe(r.renterId);
      }
    }
  });

  it("keeps the same ids on every run, so reseeding upserts", () => {
    const later = demoRentals(demo.items, new Date(now.getTime() + 3 * DAY));
    expect(later.map((r) => r.id)).toEqual(rentals.map((r) => r.id));
    expect(later.map((r) => r.payment?.txRef)).toEqual(rentals.map((r) => r.payment?.txRef));
    expect(later.flatMap((r) => r.ledger.map((e) => e.idempotencyKey))).toEqual(
      rentals.flatMap((r) => r.ledger.map((e) => e.idempotencyKey)),
    );
  });

  it("keeps the rentals seeded before the hold state on their ids and items", () => {
    expect(rentals.slice(0, 3).map((r) => [r.id, r.status])).toEqual([
      ["demo-rental-1", "REQUESTED"],
      ["demo-rental-2", "CONFIRMED"],
      ["demo-rental-3", "COMPLETED"],
    ]);
  });
});
