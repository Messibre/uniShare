import { describe, it, expect } from "vitest";
import demo from "@/prisma/demo-items.json";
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
});

describe("demoRentals()", () => {
  const now = new Date("2026-12-15T09:00:00.000Z");
  const rentals = demoRentals(demo.items, now);
  const itemById = new Map(demo.items.map((i) => [i.id, i]));
  const DAY = 24 * 60 * 60 * 1000;

  it("seeds one rental in each state the dashboard shows", () => {
    expect(rentals.map((r) => r.status).sort()).toEqual([
      "COMPLETED",
      "CONFIRMED",
      "REQUESTED",
    ]);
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
      if (r.status === "REQUESTED") expect(r.payment).toBeNull();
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
  });
});
