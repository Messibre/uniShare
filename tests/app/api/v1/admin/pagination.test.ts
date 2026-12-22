import { describe, it, expect, vi, beforeEach } from "vitest";
import prismaMock from "@/tests/lib/__mocks__/prisma";
import { makeRequest } from "@/tests/test/helpers";

vi.mock("@/lib/prisma", () => ({ default: prismaMock }));
vi.mock("@/lib/auth-guard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-guard")>()),
  requireAdmin: vi.fn(),
}));

import { requireAdmin } from "@/lib/auth-guard";
import { GET as listUsers } from "@/app/api/v1/admin/users/route";
import { GET as listRentals } from "@/app/api/v1/admin/rentals/route";
import { GET as listItems } from "@/app/api/v1/admin/items/route";

const rows = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `row-${i + 1}` }));

function findManyArgs(model: "endUser" | "rental" | "item") {
  return prismaMock[model].findMany.mock.calls[0][0];
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireAdmin).mockResolvedValue({ id: "admin-1" } as any);
});

describe("admin users list", () => {
  it("returns one page and a cursor for the next", async () => {
    prismaMock.endUser.findMany.mockResolvedValue(rows(21));

    const res = await listUsers(makeRequest("/api/v1/admin/users"));
    const body = await res.json();

    expect(body.users).toHaveLength(20);
    expect(body.nextCursor).toBe("row-20");
    expect(findManyArgs("endUser")).toMatchObject({
      take: 21,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
  });

  it("has no next cursor on the last page", async () => {
    prismaMock.endUser.findMany.mockResolvedValue(rows(3));
    const body = await (await listUsers(makeRequest("/api/v1/admin/users"))).json();
    expect(body.nextCursor).toBeNull();
  });

  it("continues after the cursor, sorted and searched on the server", async () => {
    prismaMock.endUser.findMany.mockResolvedValue([]);

    await listUsers(
      makeRequest("/api/v1/admin/users", {
        searchParams: { cursor: "row-20", sort: "fullName:asc", search: "abe" },
      }),
    );

    expect(findManyArgs("endUser")).toMatchObject({
      cursor: { id: "row-20" },
      skip: 1,
      orderBy: [{ fullName: "asc" }, { id: "asc" }],
      where: {
        OR: [
          { fullName: { contains: "abe", mode: "insensitive" } },
          { email: { contains: "abe", mode: "insensitive" } },
        ],
      },
    });
  });

  it("ignores a sort on a column it does not offer", async () => {
    prismaMock.endUser.findMany.mockResolvedValue([]);
    await listUsers(
      makeRequest("/api/v1/admin/users", {
        searchParams: { sort: "passwordHash:asc" },
      }),
    );
    expect(findManyArgs("endUser").orderBy).toEqual([
      { createdAt: "asc" },
      { id: "asc" },
    ]);
  });
});

describe("admin rentals list", () => {
  it("pages, filters by status and searches item and people", async () => {
    prismaMock.rental.findMany.mockResolvedValue(rows(21));

    const res = await listRentals(
      makeRequest("/api/v1/admin/rentals", {
        searchParams: { status: "REQUESTED", search: "camera", sort: "totalPrice:desc" },
      }),
    );
    const body = await res.json();

    expect(body.rentals).toHaveLength(20);
    expect(body.nextCursor).toBe("row-20");
    expect(findManyArgs("rental")).toMatchObject({
      take: 21,
      orderBy: [{ totalPrice: "desc" }, { id: "desc" }],
      where: {
        status: "REQUESTED",
        OR: [
          { item: { name: { contains: "camera", mode: "insensitive" } } },
          { renter: { fullName: { contains: "camera", mode: "insensitive" } } },
          { renter: { email: { contains: "camera", mode: "insensitive" } } },
          { owner: { fullName: { contains: "camera", mode: "insensitive" } } },
        ],
      },
    });
  });
});

describe("admin platform items list", () => {
  it("lists only platform items, a small page at a time", async () => {
    prismaMock.item.findMany.mockResolvedValue(rows(51));

    const res = await listItems(
      makeRequest("/api/v1/admin/items", { searchParams: { limit: "100000" } }),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.items).toHaveLength(50);
    expect(body.nextCursor).toBe("row-50");
    expect(findManyArgs("item")).toMatchObject({
      take: 51,
      where: { ownerType: "PLATFORM", ownerId: null },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
  });

  it("counts the rentals a removal would not stop", async () => {
    prismaMock.item.findMany.mockResolvedValue([{ id: "i1", _count: { rentals: 2 } }]);
    const body = await (await listItems(makeRequest("/api/v1/admin/items"))).json();
    expect(body.items).toEqual([{ id: "i1", openRentals: 2 }]);
  });

  it("searches by name and sorts oldest first on request", async () => {
    prismaMock.item.findMany.mockResolvedValue([]);
    await listItems(
      makeRequest("/api/v1/admin/items", {
        searchParams: { search: "casio", sort: "createdAt:asc" },
      }),
    );
    expect(findManyArgs("item")).toMatchObject({
      where: {
        ownerType: "PLATFORM",
        ownerId: null,
        name: { contains: "casio", mode: "insensitive" },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
  });

  it("is admin only", async () => {
    vi.mocked(requireAdmin).mockRejectedValue(
      new Error("Forbidden – Admin access required"),
    );
    const res = await listItems(makeRequest("/api/v1/admin/items"));
    expect(res.status).toBe(403);
  });
});
