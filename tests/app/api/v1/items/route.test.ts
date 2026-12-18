import { describe, it, expect, vi } from "vitest";
import prismaMock from "@/tests/lib/__mocks__/prisma";

vi.mock("@/lib/prisma", () => ({
  default: prismaMock,
}));
vi.mock("@/lib/auth-guard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-guard")>()),
  requireAuth: vi.fn(),
}));

import prisma from "@/lib/prisma";
import { requireAuth } from "@/lib/auth-guard";
import { GET, POST } from "@/app/api/v1/items/route";
import { makeRequest } from "@/tests/test/helpers";
import { Prisma } from "@/lib/generated/prisma";
import { getItems } from "@/lib/items";

const mockedFindMany = vi.mocked(prisma.item.findMany);
const mockedCreate = vi.mocked(prisma.item.create);
const mockedRequireAuth = vi.mocked(requireAuth);

describe("GET /api/items", () => {
  it("lists curated items first, then newest, with id as the tie-breaker", async () => {
    mockedFindMany.mockResolvedValue([]);
    await GET(makeRequest("/api/items"));
    const call = mockedFindMany.mock.calls[0][0] as any;
    expect(call.orderBy).toEqual([
      { sortRank: "asc" },
      { createdAt: "desc" },
      { id: "desc" },
    ]);
  });

  it("never asks the database for owner emails (public route)", async () => {
    mockedFindMany.mockResolvedValue([]);
    await GET(makeRequest("/api/items"));
    const call = mockedFindMany.mock.calls[0][0] as any;
    expect(call.include.owner.select).not.toHaveProperty("email");
  });

  it("filters to AVAILABLE items by default", async () => {
    mockedFindMany.mockResolvedValue([]);
    const req = makeRequest("/api/items");
    await GET(req);

    expect(mockedFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: "AVAILABLE" }),
      }),
    );
  });

  it("hides paused, withdrawn and removed listings from browse", async () => {
    mockedFindMany.mockResolvedValue([]);
    await GET(makeRequest("/api/items"));
    const call = mockedFindMany.mock.calls[0][0] as any;
    expect(call.where.listingStatus).toBe("PUBLISHED");
  });

  it("shows the owner every one of their listings, paused or not", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1" } as any);
    mockedFindMany.mockResolvedValue([]);
    await GET(makeRequest("/api/items", { searchParams: { mine: "true" } }));
    const call = mockedFindMany.mock.calls[0][0] as any;
    expect(call.where).toEqual({ ownerId: "u1" });
  });

  it("applies a case-insensitive OR search across name/description", async () => {
    mockedFindMany.mockResolvedValue([]);
    const req = makeRequest("/api/items", { searchParams: { search: "bike" } });
    await GET(req);

    const call = mockedFindMany.mock.calls[0][0] as any;
    expect(call.where.OR).toEqual([
      { name: { contains: "bike", mode: "insensitive" } },
      { description: { contains: "bike", mode: "insensitive" } },
    ]);
  });

  it("applies category filter when provided", async () => {
    mockedFindMany.mockResolvedValue([]);
    const req = makeRequest("/api/items", {
      searchParams: { category: "Electronics" },
    });
    await GET(req);

    const call = mockedFindMany.mock.calls[0][0] as any;
    expect(call.where.category).toBe("Electronics");
  });

  it("applies minPrice/maxPrice range filters", async () => {
    mockedFindMany.mockResolvedValue([]);
    const req = makeRequest("/api/items", {
      searchParams: { minPrice: "10", maxPrice: "100" },
    });
    await GET(req);

    const call = mockedFindMany.mock.calls[0][0] as any;
    expect(call.where.pricePerDay).toEqual({ gte: 10, lte: 100 });
  });

  it("applies only minPrice when maxPrice is absent", async () => {
    mockedFindMany.mockResolvedValue([]);
    const req = makeRequest("/api/items", { searchParams: { minPrice: "25" } });
    await GET(req);

    const call = mockedFindMany.mock.calls[0][0] as any;
    expect(call.where.pricePerDay).toEqual({ gte: 25 });
  });

  it("filters by a known campus", async () => {
    mockedFindMany.mockResolvedValue([]);
    await GET(makeRequest("/api/items", { searchParams: { campus: "aastu" } }));
    const call = mockedFindMany.mock.calls[0][0] as any;
    expect(call.where.campusId).toBe("aastu");
  });

  it("ignores an unknown campus instead of returning nothing", async () => {
    mockedFindMany.mockResolvedValue([]);
    await GET(makeRequest("/api/items", { searchParams: { campus: "nowhere" } }));
    const call = mockedFindMany.mock.calls[0][0] as any;
    expect(call.where).not.toHaveProperty("campusId");
  });

  it("leaves the meeting point out of the public list", async () => {
    mockedFindMany.mockResolvedValue([]);
    await GET(makeRequest("/api/items"));
    const call = mockedFindMany.mock.calls[0][0] as any;
    expect(call.omit).toEqual({ meetingPoint: true });
  });

  it("keeps the meeting point in the owner's own list", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1" } as any);
    mockedFindMany.mockResolvedValue([]);
    await GET(makeRequest("/api/items", { searchParams: { mine: "true" } }));
    const call = mockedFindMany.mock.calls[0][0] as any;
    expect(call.omit).toBeUndefined();
  });

  it("returns the found items with 200", async () => {
    const items = [
      { id: "i1", pricePerDay: 30, deposit: null },
      { id: "i2", pricePerDay: 12.5, deposit: 100 },
    ];
    mockedFindMany.mockResolvedValue(items as any);
    const res = await GET(makeRequest("/api/items"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.items).toEqual(items);
  });

  it("hands out Decimal prices as plain numbers, which client components need", async () => {
    mockedFindMany.mockResolvedValue([
      { id: "i1", pricePerDay: new Prisma.Decimal("1250.50"), deposit: new Prisma.Decimal("300") },
      { id: "i2", pricePerDay: new Prisma.Decimal("15"), deposit: null },
    ] as any);
    const { items } = await getItems({});
    expect(items.map((i) => [i.pricePerDay, i.deposit])).toEqual([
      [1250.5, 300],
      [15, null],
    ]);
  });

  it("ignores a price filter that is not an amount", async () => {
    mockedFindMany.mockResolvedValue([]);
    await GET(makeRequest("/api/items", { searchParams: { minPrice: "abc" } }));
    const call = mockedFindMany.mock.calls[0][0] as any;
    expect(call.where.pricePerDay).toBeUndefined();
  });

  it("returns 500 when the database throws", async () => {
    mockedFindMany.mockRejectedValue(new Error("db down"));
    const res = await GET(makeRequest("/api/items"));
    expect(res.status).toBe(500);
  });

  describe("keyset pagination", () => {
    const row = (id: string, sortRank: number, createdAt: string) => ({
      id,
      sortRank,
      createdAt: new Date(createdAt),
      pricePerDay: 30,
      deposit: null,
    });

    it("asks for one extra row and returns a cursor when more items exist", async () => {
      mockedFindMany.mockResolvedValue([
        row("c", 0, "2026-03-03T00:00:00.000Z"),
        row("b", 1, "2026-03-02T00:00:00.000Z"),
        row("a", 1, "2026-03-01T00:00:00.000Z"),
      ] as any);
      const res = await GET(
        makeRequest("/api/items", { searchParams: { limit: "2" } }),
      );
      const body = await res.json();

      const call = mockedFindMany.mock.calls[0][0] as any;
      expect(call.take).toBe(3);
      expect(call.skip).toBeUndefined();
      expect(body.items.map((i: any) => i.id)).toEqual(["c", "b"]);
      expect(typeof body.nextCursor).toBe("string");
      expect(body).not.toHaveProperty("pagination");
    });

    it("returns a null cursor on the last page", async () => {
      mockedFindMany.mockResolvedValue([
        row("a", 1, "2026-03-01T00:00:00.000Z"),
      ] as any);
      const res = await GET(
        makeRequest("/api/items", { searchParams: { limit: "2" } }),
      );
      const body = await res.json();
      expect(body.nextCursor).toBeNull();
    });

    it("continues strictly after the last item of the previous page", async () => {
      mockedFindMany.mockResolvedValue([
        row("c", 0, "2026-03-03T00:00:00.000Z"),
        row("b", 1, "2026-03-02T00:00:00.000Z"),
        row("a", 1, "2026-03-01T00:00:00.000Z"),
      ] as any);
      const first = await (
        await GET(makeRequest("/api/items", { searchParams: { limit: "2" } }))
      ).json();

      mockedFindMany.mockClear();
      mockedFindMany.mockResolvedValue([]);
      await GET(
        makeRequest("/api/items", {
          searchParams: { limit: "2", cursor: first.nextCursor },
        }),
      );

      const call = mockedFindMany.mock.calls[0][0] as any;
      const at = new Date("2026-03-02T00:00:00.000Z");
      expect(call.where.AND).toEqual([
        {
          OR: [
            { sortRank: { gt: 1 } },
            { sortRank: 1, createdAt: { lt: at } },
            { sortRank: 1, createdAt: at, id: { lt: "b" } },
          ],
        },
      ]);
      expect(call.where.status).toBe("AVAILABLE");
    });

    it("keeps the search filter alongside the cursor", async () => {
      mockedFindMany.mockResolvedValue([
        row("b", 1, "2026-03-02T00:00:00.000Z"),
        row("a", 1, "2026-03-01T00:00:00.000Z"),
      ] as any);
      const first = await (
        await GET(
          makeRequest("/api/items", {
            searchParams: { limit: "1", search: "bike" },
          }),
        )
      ).json();

      mockedFindMany.mockClear();
      mockedFindMany.mockResolvedValue([]);
      await GET(
        makeRequest("/api/items", {
          searchParams: { limit: "1", search: "bike", cursor: first.nextCursor },
        }),
      );

      const call = mockedFindMany.mock.calls[0][0] as any;
      expect(call.where.OR).toHaveLength(2);
      expect(call.where.AND).toHaveLength(1);
    });

    it("stops counting past 1,000 matches and says the total is capped", async () => {
      mockedFindMany.mockResolvedValue([]);
      vi.mocked(prisma.item.count).mockResolvedValue(1001);
      const body = await (await GET(makeRequest("/api/items"))).json();
      expect(vi.mocked(prisma.item.count).mock.calls[0][0]).toMatchObject({
        take: 1001,
      });
      expect(body.total).toBe(1000);
      expect(body.totalCapped).toBe(true);
    });

    it("reports an exact total below the cap", async () => {
      mockedFindMany.mockResolvedValue([]);
      vi.mocked(prisma.item.count).mockResolvedValue(42);
      const body = await (await GET(makeRequest("/api/items"))).json();
      expect(body.total).toBe(42);
      expect(body.totalCapped).toBe(false);
    });

    it("counts the curated items among the matches", async () => {
      mockedFindMany.mockResolvedValue([]);
      vi.mocked(prisma.item.count).mockImplementation((async (args: any) =>
        args.where.isSynthetic === false ? 50 : 1001) as any);
      const body = await (
        await GET(makeRequest("/api/items", { searchParams: { category: "Electronics" } }))
      ).json();

      const curatedCall = vi
        .mocked(prisma.item.count)
        .mock.calls.find(([args]: any) => args.where.isSynthetic === false)![0] as any;
      expect(curatedCall.where).toMatchObject({ category: "Electronics", isSynthetic: false });
      expect(body.curated).toBe(50);
      expect(body.total).toBe(1000);
    });

    it("returns 400 for a cursor it did not issue", async () => {
      const res = await GET(
        makeRequest("/api/items", { searchParams: { cursor: "not-a-cursor" } }),
      );
      expect(res.status).toBe(400);
      expect(mockedFindMany).not.toHaveBeenCalled();
    });
  });
});

describe("POST /api/items", () => {
  const validBody = {
    name: "Mountain Bike",
    category: "Sports",
    pricePerDay: 30,
    campusId: "aastu",
    meetingPoint: "Main library entrance",
  };

  it("returns 401 when the caller is not authenticated", async () => {
    mockedRequireAuth.mockRejectedValue(new Error("Unauthorized"));
    const req = makeRequest("/api/items", { method: "POST", body: validBody });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("returns 403 when the authenticated user is not ID-verified", async () => {
    mockedRequireAuth.mockResolvedValue({
      id: "u1",
      isIdVerified: false,
    } as any);
    const req = makeRequest("/api/items", { method: "POST", body: validBody });
    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toMatch(/verify your ID/i);
    expect(body.code).toBe("VERIFICATION_REQUIRED");
  });

  it("returns 400 when the body fails schema validation", async () => {
    mockedRequireAuth.mockResolvedValue({
      id: "u1",
      isIdVerified: true,
    } as any);
    const req = makeRequest("/api/items", {
      method: "POST",
      body: { name: "ab", category: "", pricePerDay: -5 },
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("creates an item owned by the authenticated user with status AVAILABLE", async () => {
    mockedRequireAuth.mockResolvedValue({
      id: "u1",
      isIdVerified: true,
    } as any);
    mockedCreate.mockResolvedValue({ id: "item_new", ...validBody } as any);

    const req = makeRequest("/api/items", { method: "POST", body: validBody });
    const res = await POST(req);

    expect(res.status).toBe(201);
    expect(mockedCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        name: validBody.name,
        ownerType: "USER",
        ownerId: "u1",
        status: "AVAILABLE",
        deposit: 0,
      }),
    });
  });

  it("stores the campus the listing names", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", isIdVerified: true } as any);
    mockedCreate.mockResolvedValue({} as any);
    await POST(makeRequest("/api/items", { method: "POST", body: validBody }));
    const call = mockedCreate.mock.calls[0][0] as any;
    expect(call.data.campusId).toBe("aastu");
  });

  it("rejects a campus that is not on the list", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", isIdVerified: true } as any);
    const res = await POST(
      makeRequest("/api/items", {
        method: "POST",
        body: { ...validBody, campusId: "nowhere" },
      }),
    );
    expect(res.status).toBe(400);
    expect(mockedCreate).not.toHaveBeenCalled();
  });

  it("uses the owner's campus when the listing names none", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", isIdVerified: true } as any);
    vi.mocked(prisma.endUser.findUnique).mockResolvedValue({
      campusId: "kotebe",
    } as any);
    mockedCreate.mockResolvedValue({} as any);
    const { campusId: _campusId, ...noCampus } = validBody;
    const res = await POST(
      makeRequest("/api/items", { method: "POST", body: noCampus }),
    );
    expect(res.status).toBe(201);
    const call = mockedCreate.mock.calls[0][0] as any;
    expect(call.data.campusId).toBe("kotebe");
  });

  it("refuses a listing with no campus when the owner has none either", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", isIdVerified: true } as any);
    vi.mocked(prisma.endUser.findUnique).mockResolvedValue({
      campusId: null,
    } as any);
    const { campusId: _campusId, ...noCampus } = validBody;
    const res = await POST(
      makeRequest("/api/items", { method: "POST", body: noCampus }),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/campus/i);
    expect(mockedCreate).not.toHaveBeenCalled();
  });

  it("stores the meeting point, trimmed", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", isIdVerified: true } as any);
    mockedCreate.mockResolvedValue({} as any);
    await POST(
      makeRequest("/api/items", {
        method: "POST",
        body: { ...validBody, meetingPoint: "  Main library entrance " },
      }),
    );
    const call = mockedCreate.mock.calls[0][0] as any;
    expect(call.data.meetingPoint).toBe("Main library entrance");
  });

  it.each([
    ["missing", undefined],
    ["blank", "   "],
    ["longer than 120 characters", "x".repeat(121)],
  ])("refuses a listing whose meeting point is %s", async (_label, meetingPoint) => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", isIdVerified: true } as any);
    const res = await POST(
      makeRequest("/api/items", {
        method: "POST",
        body: { ...validBody, meetingPoint },
      }),
    );
    expect(res.status).toBe(400);
    expect(mockedCreate).not.toHaveBeenCalled();
  });

  it("defaults deposit to 0 when omitted", async () => {
    mockedRequireAuth.mockResolvedValue({
      id: "u1",
      isIdVerified: true,
    } as any);
    mockedCreate.mockResolvedValue({} as any);
    const req = makeRequest("/api/items", { method: "POST", body: validBody });
    await POST(req);
    const call = mockedCreate.mock.calls[0][0] as any;
    expect(call.data.deposit).toBe(0);
  });

  it("preserves an explicit deposit value of 0 (falsy but valid)", async () => {
    mockedRequireAuth.mockResolvedValue({
      id: "u1",
      isIdVerified: true,
    } as any);
    mockedCreate.mockResolvedValue({} as any);
    const req = makeRequest("/api/items", {
      method: "POST",
      body: { ...validBody, deposit: 0 },
    });
    await POST(req);
    const call = mockedCreate.mock.calls[0][0] as any;
    expect(call.data.deposit).toBe(0);
  });

  it("returns 500 on unexpected database errors", async () => {
    mockedRequireAuth.mockResolvedValue({
      id: "u1",
      isIdVerified: true,
    } as any);
    mockedCreate.mockRejectedValue(new Error("db exploded"));
    const req = makeRequest("/api/items", { method: "POST", body: validBody });
    const res = await POST(req);
    expect(res.status).toBe(500);
  });
});
