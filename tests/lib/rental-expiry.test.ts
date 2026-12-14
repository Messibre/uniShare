import { describe, it, expect, vi, beforeEach } from "vitest";
import prismaMock from "./__mocks__/prisma";

vi.mock("@/lib/prisma", () => ({ default: prismaMock }));

import { expireUnpaidRentals } from "@/lib/rental-expiry";

const now = new Date("2026-12-14T12:00:00Z");
const cutoff = new Date("2026-12-14T11:30:00Z");

beforeEach(() => {
  vi.mocked(prismaMock.$transaction).mockImplementation(((fn: any) =>
    fn(prismaMock)) as any);
  vi.mocked(prismaMock.rental.updateMany).mockResolvedValue({ count: 1 } as any);
  vi.mocked(prismaMock.rentalStatusLog.create).mockResolvedValue({} as any);
});

describe("expireUnpaidRentals()", () => {
  it("only picks PENDING rentals older than 30 minutes with no payment under way", async () => {
    vi.mocked(prismaMock.rental.findMany).mockResolvedValue([]);
    await expireUnpaidRentals({ now });

    const where = vi.mocked(prismaMock.rental.findMany).mock.calls[0][0]!.where;
    expect(where).toEqual({
      status: "PENDING",
      deletedAt: null,
      createdAt: { lt: cutoff },
      payments: {
        none: {
          OR: [
            { status: "SUCCESS" },
            { status: "PENDING", createdAt: { gte: cutoff } },
          ],
        },
      },
    });
  });

  it("can be limited to one item", async () => {
    vi.mocked(prismaMock.rental.findMany).mockResolvedValue([]);
    await expireUnpaidRentals({ now, itemId: "item_1" });
    const where = vi.mocked(prismaMock.rental.findMany).mock.calls[0][0]!.where;
    expect(where).toMatchObject({ itemId: "item_1", status: "PENDING" });
  });

  it("cancels each stale rental and records why", async () => {
    vi.mocked(prismaMock.rental.findMany).mockResolvedValue([
      { id: "r1" },
      { id: "r2" },
    ] as any);

    const expired = await expireUnpaidRentals({ now });

    expect(expired).toBe(2);
    expect(prismaMock.rental.updateMany).toHaveBeenCalledWith({
      where: { id: "r1", status: "PENDING" },
      data: { status: "CANCELLED" },
    });
    expect(prismaMock.rentalStatusLog.create).toHaveBeenCalledWith({
      data: {
        rentalId: "r1",
        oldStatus: "PENDING",
        newStatus: "CANCELLED",
        note: "Expired: not paid within 30 minutes",
      },
    });
  });

  it("leaves a rental alone if its status changed in the meantime", async () => {
    vi.mocked(prismaMock.rental.findMany).mockResolvedValue([{ id: "r1" }] as any);
    vi.mocked(prismaMock.rental.updateMany).mockResolvedValue({ count: 0 } as any);

    expect(await expireUnpaidRentals({ now })).toBe(0);
    expect(prismaMock.rentalStatusLog.create).not.toHaveBeenCalled();
  });
});
