import { describe, it, expect, vi, beforeEach } from "vitest";
import prismaMock from "@/tests/lib/__mocks__/prisma";

vi.mock("@/lib/prisma", () => ({ default: prismaMock }));
vi.mock("@/lib/auth-guard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-guard")>()),
  requireAdmin: vi.fn(),
}));

import { requireAdmin } from "@/lib/auth-guard";
import { DELETE, POST } from "@/app/api/v1/admin/items/[id]/blocks/route";
import { makeRequest, ctx } from "@/tests/test/helpers";

const admin = { id: "admin_1", role: "ADMIN" };
const body = {
  startDate: "2099-02-01T00:00:00.000Z",
  endDate: "2099-02-05T00:00:00.000Z",
  reason: "Battery replacement",
};
const post = (b: unknown = body) =>
  POST(makeRequest("/api/v1/admin/items/item_1/blocks", { method: "POST", body: b }), ctx({ id: "item_1" }));

beforeEach(() => {
  vi.mocked(requireAdmin).mockResolvedValue(admin as any);
  prismaMock.$transaction.mockImplementation(async (fn: any) => fn(prismaMock));
  prismaMock.item.findUnique.mockResolvedValue({ id: "item_1" });
  prismaMock.rental.findFirst.mockResolvedValue(null);
  prismaMock.availabilityBlock.create.mockResolvedValue({ id: "block_1", reason: body.reason });
  prismaMock.adminAuditLog.create.mockResolvedValue({});
  prismaMock.$queryRaw.mockResolvedValue([]);
});

describe("POST /api/v1/admin/items/[id]/blocks", () => {
  it("refuses anyone but an admin", async () => {
    vi.mocked(requireAdmin).mockRejectedValue(new Error("Forbidden – Admin access required"));
    expect((await post()).status).toBe(403);
    expect(prismaMock.availabilityBlock.create).not.toHaveBeenCalled();
  });

  it("refuses an end before the start, or no reason", async () => {
    expect((await post({ ...body, endDate: body.startDate })).status).toBe(400);
    expect((await post({ ...body, reason: " " })).status).toBe(400);
  });

  it("returns 404 for an unknown item", async () => {
    prismaMock.item.findUnique.mockResolvedValue(null);
    expect((await post()).status).toBe(404);
  });

  it("refuses dates a hold or booking covers", async () => {
    prismaMock.rental.findFirst.mockResolvedValue({ id: "rental_9" });
    const res = await post();
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ rentalId: "rental_9" });
    expect(prismaMock.availabilityBlock.create).not.toHaveBeenCalled();
  });

  it("blocks the dates under the item lock and audits it", async () => {
    const res = await post();
    expect(res.status).toBe(201);
    expect(prismaMock.$queryRaw).toHaveBeenCalled();
    expect(prismaMock.availabilityBlock.create).toHaveBeenCalledWith({
      data: {
        itemId: "item_1",
        startDate: new Date(body.startDate),
        endDate: new Date(body.endDate),
        reason: body.reason,
        createdById: "admin_1",
      },
    });
    expect(prismaMock.adminAuditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: "ITEM_BLOCK_DATES", targetId: "item_1" }),
    });
  });
});

describe("DELETE /api/v1/admin/items/[id]/blocks", () => {
  const del = (blockId?: string) =>
    DELETE(
      makeRequest("/api/v1/admin/items/item_1/blocks", {
        method: "DELETE",
        searchParams: blockId ? { blockId } : undefined,
      }),
      ctx({ id: "item_1" }),
    );

  it("needs a block of this item", async () => {
    expect((await del()).status).toBe(400);
    prismaMock.availabilityBlock.findFirst.mockResolvedValue(null);
    expect((await del("nope")).status).toBe(404);
  });

  it("gives the dates back and audits it", async () => {
    prismaMock.availabilityBlock.findFirst.mockResolvedValue({
      id: "block_1",
      itemId: "item_1",
      startDate: new Date(body.startDate),
      endDate: new Date(body.endDate),
      reason: body.reason,
    });
    prismaMock.availabilityBlock.delete.mockResolvedValue({});
    expect((await del("block_1")).status).toBe(200);
    expect(prismaMock.availabilityBlock.delete).toHaveBeenCalledWith({ where: { id: "block_1" } });
    expect(prismaMock.adminAuditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: "ITEM_UNBLOCK_DATES" }),
    });
  });
});
