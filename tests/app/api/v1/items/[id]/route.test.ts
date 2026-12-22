import { describe, it, expect, vi, beforeEach } from "vitest";
import prismaMock from "@/tests/lib/__mocks__/prisma";

vi.mock("@/lib/prisma", () => ({
  default: prismaMock,
}));
vi.mock("@/lib/auth-guard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-guard")>()),
  requireAuth: vi.fn(),
  getCurrentUser: vi.fn(),
}));

import prisma from "@/lib/prisma";
import { requireAuth, getCurrentUser } from "@/lib/auth-guard";
import { GET, PATCH, DELETE } from "@/app/api/v1/items/[id]/route";
import { makeRequest, ctx } from "@/tests/test/helpers";

const mockedFindUnique = vi.mocked(prisma.item.findUnique);
const mockedUpdate = vi.mocked(prisma.item.update);
const mockedRentalCount = vi.mocked(prisma.rental.count);
const mockedRentals = vi.mocked(prisma.rental.findMany);
const mockedBlocks = vi.mocked(prisma.availabilityBlock.findMany);
const mockedRequireAuth = vi.mocked(requireAuth);
const mockedGetCurrentUser = vi.mocked(getCurrentUser);

beforeEach(() => {
  mockedRentalCount.mockResolvedValue(0);
  mockedRentals.mockResolvedValue([]);
  mockedBlocks.mockResolvedValue([]);
});

describe("GET /api/items/[id]", () => {
  it("never asks the database for the owner's email (public route)", async () => {
    mockedFindUnique.mockResolvedValue({ id: "item_1" } as any);
    await GET(makeRequest("/api/items/item_1"), ctx({ id: "item_1" }));
    const call = mockedFindUnique.mock.calls[0][0] as any;
    expect(call.include.owner.select).not.toHaveProperty("email");
  });

  describe.each(["WITHDRAWN", "REMOVED"])("%s listings", (listingStatus) => {
    const removed = {
      id: "item_1",
      ownerId: "owner_1",
      listingStatus,
      owner: {},
      rentals: [],
    };

    it("returns 404 to an anonymous caller", async () => {
      mockedFindUnique.mockResolvedValue(removed as any);
      mockedGetCurrentUser.mockResolvedValue(null);
      const res = await GET(
        makeRequest("/api/items/item_1"),
        ctx({ id: "item_1" }),
      );
      expect(res.status).toBe(404);
    });

    it("returns 404 to a logged-in user who is not the owner", async () => {
      mockedFindUnique.mockResolvedValue(removed as any);
      mockedGetCurrentUser.mockResolvedValue({
        id: "someone_else",
        role: "STUDENT",
      } as any);
      const res = await GET(
        makeRequest("/api/items/item_1"),
        ctx({ id: "item_1" }),
      );
      expect(res.status).toBe(404);
    });

    it("returns the item to its owner", async () => {
      mockedFindUnique.mockResolvedValue(removed as any);
      mockedGetCurrentUser.mockResolvedValue({
        id: "owner_1",
        role: "STUDENT",
      } as any);
      const res = await GET(
        makeRequest("/api/items/item_1"),
        ctx({ id: "item_1" }),
      );
      expect(res.status).toBe(200);
    });

    it("returns the item to an admin", async () => {
      mockedFindUnique.mockResolvedValue(removed as any);
      mockedGetCurrentUser.mockResolvedValue({
        id: "admin_1",
        role: "ADMIN",
      } as any);
      const res = await GET(
        makeRequest("/api/items/item_1"),
        ctx({ id: "item_1" }),
      );
      expect(res.status).toBe(200);
    });
  });

  it("shows a paused listing to anyone, so its link still explains itself", async () => {
    mockedFindUnique.mockResolvedValue({
      id: "item_1",
      ownerId: "owner_1",
      listingStatus: "PAUSED",
      owner: {},
      rentals: [],
    } as any);
    mockedGetCurrentUser.mockResolvedValue(null);
    const res = await GET(makeRequest("/api/items/item_1"), ctx({ id: "item_1" }));
    expect(res.status).toBe(200);
    expect((await res.json()).item.listingStatus).toBe("PAUSED");
  });

  describe("meeting point", () => {
    const item = {
      id: "item_1",
      ownerId: "owner_1",
      meetingPoint: "Library main entrance",
      owner: {},
      rentals: [],
    };

    it("is hidden from a signed-out visitor", async () => {
      mockedFindUnique.mockResolvedValue(item as any);
      mockedGetCurrentUser.mockResolvedValue(null);
      const res = await GET(makeRequest("/api/items/item_1"), ctx({ id: "item_1" }));
      const body = await res.json();
      expect(res.status).toBe(200);
      expect(body.item).not.toHaveProperty("meetingPoint");
      expect(body.item.id).toBe("item_1");
    });

    it("is shown to a signed-in user", async () => {
      mockedFindUnique.mockResolvedValue(item as any);
      mockedGetCurrentUser.mockResolvedValue({ id: "u9", role: "STUDENT" } as any);
      const res = await GET(makeRequest("/api/items/item_1"), ctx({ id: "item_1" }));
      const body = await res.json();
      expect(body.item.meetingPoint).toBe("Library main entrance");
    });
  });

  it("returns 404 when the item doesn't exist", async () => {
    mockedFindUnique.mockResolvedValue(null);
    const res = await GET(
      makeRequest("/api/items/missing"),
      ctx({ id: "missing" }),
    );
    expect(res.status).toBe(404);
  });

  it("returns the item with owner/rentals included on success", async () => {
    const item = { id: "item_1", name: "Bike", owner: {}, rentals: [] };
    mockedFindUnique.mockResolvedValue(item as any);
    const res = await GET(
      makeRequest("/api/items/item_1"),
      ctx({ id: "item_1" }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.item).toEqual({ ...item, unavailable: [] });
  });

  describe("unavailable dates", () => {
    const range = (start: string, end: string) => ({
      startDate: new Date(start),
      endDate: new Date(end),
    });

    beforeEach(() => {
      mockedFindUnique.mockResolvedValue({
        id: "item_1",
        listingStatus: "PUBLISHED",
        owner: {},
        rentals: [],
      } as never);
      mockedGetCurrentUser.mockResolvedValue(null);
    });

    it("lists rentals and admin blocks together, soonest first, for anyone", async () => {
      mockedRentals.mockResolvedValue([range("2099-03-10", "2099-03-13")] as never);
      mockedBlocks.mockResolvedValue([range("2099-03-01", "2099-03-03")] as never);
      const res = await GET(makeRequest("/api/items/item_1"), ctx({ id: "item_1" }));
      expect((await res.json()).item.unavailable).toEqual([
        { startDate: "2099-03-01T00:00:00.000Z", endDate: "2099-03-03T00:00:00.000Z" },
        { startDate: "2099-03-10T00:00:00.000Z", endDate: "2099-03-13T00:00:00.000Z" },
      ]);
    });

    it("asks for every status that blocks a request, and only for dates", async () => {
      await GET(makeRequest("/api/items/item_1"), ctx({ id: "item_1" }));
      const rentals = mockedRentals.mock.calls[0][0] as unknown as {
        where: { AND: [Record<string, unknown>, Record<string, unknown>] };
        select: unknown;
      };
      const [blocking, scope] = rentals.where.AND;
      expect(blocking).toMatchObject({
        deletedAt: null,
        returnedAt: null,
        status: {
          in: [
            "AWAITING_PAYMENT",
            "CONFIRMED",
            "ACTIVE",
            "OVERDUE",
            "RETURN_PENDING",
            "DISPUTED",
          ],
        },
        NOT: { status: "AWAITING_PAYMENT" },
      });
      expect(scope.itemId).toBe("item_1");
      const dates = { startDate: true, endDate: true };
      expect(rentals.select).toEqual(dates);
      expect((mockedBlocks.mock.calls[0][0] as unknown as { select: unknown }).select).toEqual(dates);
    });

    it("is not read for a listing the visitor may not see", async () => {
      mockedFindUnique.mockResolvedValue({ id: "item_1", listingStatus: "WITHDRAWN" } as never);
      const res = await GET(makeRequest("/api/items/item_1"), ctx({ id: "item_1" }));
      expect(res.status).toBe(404);
      expect(mockedRentals).not.toHaveBeenCalled();
    });
  });

  it("only includes CONFIRMED/ACTIVE rentals in the availability query", async () => {
    mockedFindUnique.mockResolvedValue({ id: "item_1" } as any);
    await GET(makeRequest("/api/items/item_1"), ctx({ id: "item_1" }));
    const call = mockedFindUnique.mock.calls[0][0] as any;
    expect(call.include.rentals.where.status.in).toEqual([
      "CONFIRMED",
      "ACTIVE",
    ]);
  });

  it("returns 500 on unexpected database errors", async () => {
    mockedFindUnique.mockRejectedValue(new Error("db down"));
    const res = await GET(
      makeRequest("/api/items/item_1"),
      ctx({ id: "item_1" }),
    );
    expect(res.status).toBe(500);
  });
});

describe("PATCH /api/items/[id]", () => {
  it("returns 401 when not authenticated", async () => {
    mockedRequireAuth.mockRejectedValue(new Error("Unauthorized"));
    const res = await PATCH(
      makeRequest("/api/items/item_1", {
        method: "PATCH",
        body: { name: "New Name" },
      }),
      ctx({ id: "item_1" }),
    );
    expect(res.status).toBe(401);
  });

  it("returns 404 when the item doesn't exist", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "STUDENT" } as any);
    mockedFindUnique.mockResolvedValue(null);
    const res = await PATCH(
      makeRequest("/api/items/missing", {
        method: "PATCH",
        body: { name: "New Name" },
      }),
      ctx({ id: "missing" }),
    );
    expect(res.status).toBe(404);
  });

  it("returns 403 when a non-owner, non-admin user tries to edit", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u2", role: "STUDENT" } as any);
    mockedFindUnique.mockResolvedValue({
      ownerId: "u1",
      ownerType: "USER",
    } as any);
    const res = await PATCH(
      makeRequest("/api/items/item_1", {
        method: "PATCH",
        body: { name: "New Name" },
      }),
      ctx({ id: "item_1" }),
    );
    expect(res.status).toBe(403);
  });

  it("allows the owner to edit their own item", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "STUDENT" } as any);
    mockedFindUnique.mockResolvedValue({
      ownerId: "u1",
      ownerType: "USER",
    } as any);
    mockedUpdate.mockResolvedValue({ id: "item_1", name: "New Name" } as any);
    const res = await PATCH(
      makeRequest("/api/items/item_1", {
        method: "PATCH",
        body: { name: "New Name" },
      }),
      ctx({ id: "item_1" }),
    );
    expect(res.status).toBe(200);
  });

  it("lets the owner change the meeting point, trimmed", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "STUDENT" } as any);
    mockedFindUnique.mockResolvedValue({ ownerId: "u1", ownerType: "USER" } as any);
    mockedUpdate.mockResolvedValue({ id: "item_1" } as any);
    const res = await PATCH(
      makeRequest("/api/items/item_1", {
        method: "PATCH",
        body: { meetingPoint: "  Cafeteria, block 3  " },
      }),
      ctx({ id: "item_1" }),
    );
    expect(res.status).toBe(200);
    expect((mockedUpdate.mock.calls[0][0] as any).data.meetingPoint).toBe(
      "Cafeteria, block 3",
    );
  });

  it.each([
    ["takes the photo off for null", { imageUrl: null }, { imageUrl: null }],
    ["keeps the photo when it is left out", { name: "New Name" }, { name: "New Name" }],
  ])("%s", async (_label, body, data) => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "STUDENT" } as never);
    mockedFindUnique.mockResolvedValue({ ownerId: "u1", ownerType: "USER" } as never);
    mockedUpdate.mockResolvedValue({ id: "item_1" } as never);
    const res = await PATCH(
      makeRequest("/api/items/item_1", { method: "PATCH", body }),
      ctx({ id: "item_1" }),
    );
    expect(res.status).toBe(200);
    expect((mockedUpdate.mock.calls[0][0] as unknown as { data: unknown }).data).toEqual(data);
  });

  it("still refuses a photo from outside UniShare", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "STUDENT" } as never);
    mockedFindUnique.mockResolvedValue({ ownerId: "u1", ownerType: "USER" } as never);
    const res = await PATCH(
      makeRequest("/api/items/item_1", {
        method: "PATCH",
        body: { imageUrl: "https://example.com/a.jpg" },
      }),
      ctx({ id: "item_1" }),
    );
    expect(res.status).toBe(400);
  });

  it("allows an ADMIN to edit an item they don't own", async () => {
    mockedRequireAuth.mockResolvedValue({
      id: "admin_1",
      role: "ADMIN",
    } as any);
    mockedFindUnique.mockResolvedValue({
      ownerId: "someone_else",
      ownerType: "USER",
    } as any);
    mockedUpdate.mockResolvedValue({ id: "item_1" } as any);
    const res = await PATCH(
      makeRequest("/api/items/item_1", {
        method: "PATCH",
        body: { name: "New Name" },
      }),
      ctx({ id: "item_1" }),
    );
    expect(res.status).toBe(200);
  });

  it("returns 400 when the update body fails validation", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "STUDENT" } as any);
    mockedFindUnique.mockResolvedValue({
      ownerId: "u1",
      ownerType: "USER",
    } as any);
    const res = await PATCH(
      makeRequest("/api/items/item_1", {
        method: "PATCH",
        body: { listingStatus: "NOT_A_REAL_STATUS" },
      }),
      ctx({ id: "item_1" }),
    );
    expect(res.status).toBe(400);
  });

  it("does not let an owner set the admin-only REMOVED listing status", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "STUDENT" } as any);
    mockedFindUnique.mockResolvedValue({
      ownerId: "u1",
      ownerType: "USER",
      listingStatus: "PUBLISHED",
    } as any);
    const res = await PATCH(
      makeRequest("/api/items/item_1", { method: "PATCH", body: { listingStatus: "REMOVED" } }),
      ctx({ id: "item_1" }),
    );
    expect(res.status).toBe(400);
    expect(mockedUpdate).not.toHaveBeenCalled();
  });

  describe("listing status", () => {
    const owned = (listingStatus: string) => {
      mockedRequireAuth.mockResolvedValue({ id: "u1", role: "STUDENT" } as any);
      mockedFindUnique.mockResolvedValue({
        ownerId: "u1",
        ownerType: "USER",
        listingStatus,
      } as any);
      mockedUpdate.mockResolvedValue({ id: "item_1" } as any);
    };
    const patch = (body: unknown) =>
      PATCH(
        makeRequest("/api/items/item_1", { method: "PATCH", body }),
        ctx({ id: "item_1" }),
      );

    it.each([
      ["pause", "PUBLISHED", "PAUSED"],
      ["resume", "PAUSED", "PUBLISHED"],
      ["withdraw", "PUBLISHED", "WITHDRAWN"],
      ["relist", "WITHDRAWN", "PUBLISHED"],
    ])("lets the owner %s a listing", async (_label, from, to) => {
      owned(from);
      const res = await patch({ listingStatus: to });
      expect(res.status).toBe(200);
      expect((mockedUpdate.mock.calls[0][0] as any).data).toEqual({
        listingStatus: to,
      });
    });

    it("lets the owner pause while a rental is booked", async () => {
      owned("PUBLISHED");
      mockedRentalCount.mockResolvedValue(1);
      const res = await patch({ listingStatus: "PAUSED" });
      expect(res.status).toBe(200);
    });

    it("refuses to withdraw a listing with a confirmed or active rental", async () => {
      owned("PUBLISHED");
      mockedRentalCount.mockResolvedValue(1);
      const res = await patch({ listingStatus: "WITHDRAWN" });
      expect(res.status).toBe(409);
      expect((await res.json()).error).toMatch(/confirmed or active rental/i);
      expect(mockedUpdate).not.toHaveBeenCalled();
      const where = (mockedRentalCount.mock.calls[0][0] as any).where;
      expect(where).toMatchObject({
        itemId: "item_1",
        status: { in: ["CONFIRMED", "ACTIVE"] },
        deletedAt: null,
      });
    });

    it("does not let the owner relist a listing an admin removed", async () => {
      owned("REMOVED");
      const res = await patch({ listingStatus: "PUBLISHED" });
      expect(res.status).toBe(403);
      expect((await res.json()).error).toMatch(/admin/i);
      expect(mockedUpdate).not.toHaveBeenCalled();
    });
  });

  describe("while the item has a CONFIRMED or ACTIVE rental", () => {
    it("still allows edits that do not withdraw the listing", async () => {
      mockedRequireAuth.mockResolvedValue({ id: "u1", role: "STUDENT" } as any);
      mockedFindUnique.mockResolvedValue({
        ownerId: "u1",
        ownerType: "USER",
      } as any);
      mockedRentalCount.mockResolvedValue(1);
      mockedUpdate.mockResolvedValue({ id: "item_1" } as any);
      const res = await PATCH(
        makeRequest("/api/items/item_1", {
          method: "PATCH",
          body: { name: "New Name" },
        }),
        ctx({ id: "item_1" }),
      );
      expect(res.status).toBe(200);
    });
  });

  it("returns 500 on unexpected database errors", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "STUDENT" } as any);
    mockedFindUnique.mockRejectedValue(new Error("db down"));
    const res = await PATCH(
      makeRequest("/api/items/item_1", {
        method: "PATCH",
        body: { name: "New Name" },
      }),
      ctx({ id: "item_1" }),
    );
    expect(res.status).toBe(500);
  });
});

describe("DELETE /api/items/[id]", () => {
  it("returns 401 when not authenticated", async () => {
    mockedRequireAuth.mockRejectedValue(new Error("Unauthorized"));
    const res = await DELETE(
      makeRequest("/api/items/item_1", { method: "DELETE" }),
      ctx({ id: "item_1" }),
    );
    expect(res.status).toBe(401);
  });

  it("returns 404 when the item doesn't exist", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "STUDENT" } as any);
    mockedFindUnique.mockResolvedValue(null);
    const res = await DELETE(
      makeRequest("/api/items/missing", { method: "DELETE" }),
      ctx({ id: "missing" }),
    );
    expect(res.status).toBe(404);
  });

  it("returns 403 when a non-owner, non-admin tries to delete", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u2", role: "STUDENT" } as any);
    mockedFindUnique.mockResolvedValue({
      ownerId: "u1",
      ownerType: "USER",
    } as any);
    const res = await DELETE(
      makeRequest("/api/items/item_1", { method: "DELETE" }),
      ctx({ id: "item_1" }),
    );
    expect(res.status).toBe(403);
  });

  it("returns 409 and keeps the item while a CONFIRMED or ACTIVE rental exists", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "STUDENT" } as any);
    mockedFindUnique.mockResolvedValue({
      ownerId: "u1",
      ownerType: "USER",
      listingStatus: "PUBLISHED",
    } as any);
    mockedRentalCount.mockResolvedValue(1);
    const res = await DELETE(
      makeRequest("/api/items/item_1", { method: "DELETE" }),
      ctx({ id: "item_1" }),
    );
    expect(res.status).toBe(409);
    expect(mockedUpdate).not.toHaveBeenCalled();
  });

  it("withdraws the listing (REMOVED stays admin-only)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "STUDENT" } as any);
    mockedFindUnique.mockResolvedValue({
      ownerId: "u1",
      ownerType: "USER",
      listingStatus: "PUBLISHED",
    } as any);
    mockedUpdate.mockResolvedValue({ id: "item_1" } as any);

    const res = await DELETE(
      makeRequest("/api/items/item_1", { method: "DELETE" }),
      ctx({ id: "item_1" }),
    );

    expect(res.status).toBe(200);
    expect(mockedUpdate).toHaveBeenCalledWith({
      where: { id: "item_1" },
      data: { listingStatus: "WITHDRAWN" },
    });
  });

  it("returns 500 on unexpected database errors", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "STUDENT" } as any);
    mockedFindUnique.mockRejectedValue(new Error("db down"));
    const res = await DELETE(
      makeRequest("/api/items/item_1", { method: "DELETE" }),
      ctx({ id: "item_1" }),
    );
    expect(res.status).toBe(500);
  });
});
