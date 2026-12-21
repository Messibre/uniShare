import { describe, it, expect, vi } from "vitest";
import prismaMock from "@/tests/lib/__mocks__/prisma";
import { isOverlapViolation, transitionRental, TransitionRefused } from "@/lib/rentals/write";

describe("transitionRental", () => {
  it("refuses a move the table does not allow and writes nothing", async () => {
    await expect(
      transitionRental(prismaMock as any, {
        rental: { id: "r1", status: "REQUESTED", itemId: "i1" },
        to: "CONFIRMED",
        actor: "OWNER",
      }),
    ).rejects.toBeInstanceOf(TransitionRefused);
    expect(prismaMock.rental.updateMany).not.toHaveBeenCalled();
    expect(prismaMock.rentalStatusLog.create).not.toHaveBeenCalled();
  });

  it("returns false and logs nothing when the status changed since it was read", async () => {
    vi.mocked(prismaMock.rental.updateMany).mockResolvedValue({ count: 0 } as any);
    const moved = await transitionRental(prismaMock as any, {
      rental: { id: "r1", status: "REQUESTED", itemId: "i1" },
      to: "DECLINED",
      actor: "OWNER",
    });
    expect(moved).toBe(false);
    expect(prismaMock.rental.updateMany).toHaveBeenCalledWith({
      where: { id: "r1", status: "REQUESTED" },
      data: { status: "DECLINED" },
    });
    expect(prismaMock.rentalStatusLog.create).not.toHaveBeenCalled();
  });
});

describe("isOverlapViolation", () => {
  it("recognises the constraint error and nothing else", () => {
    expect(
      isOverlapViolation(new Error('conflicting key value violates exclusion constraint "rentals_no_overlap"')),
    ).toBe(true);
    expect(isOverlapViolation({ message: "x", meta: { constraint: "rentals_no_overlap" } })).toBe(true);
    expect(isOverlapViolation(new Error("unique constraint"))).toBe(false);
    expect(isOverlapViolation(null)).toBe(false);
  });
});
