import { describe, it, expect, vi, beforeEach } from "vitest";
import prismaMock from "./__mocks__/prisma";

vi.mock("@/lib/prisma", () => ({ default: prismaMock }));

vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  connection: vi.fn(),
}));

import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { GET as llms } from "@/app/llms.txt/route";
import { analyticsUrl } from "@/lib/analytics-url";
import { CAMPUSES } from "@/lib/campuses";
import { generateMetadata } from "@/app/(dashboard)/items/[id]/layout";

beforeEach(() => vi.mocked(prismaMock.item.findMany).mockResolvedValue([]));

describe("sitemap", () => {
  it("lists only published, curated items", async () => {
    await sitemap();
    const where = vi.mocked(prismaMock.item.findMany).mock.calls[0][0]!.where;
    expect(where).toEqual({
      listingStatus: "PUBLISHED",
      isSynthetic: false,
    });
  });
});

describe("what crawlers may read", () => {
  // The subset of robots.txt matching that our rules use.
  const { disallow } = robots().rules as { disallow: string[] };
  const blocked = (path: string) =>
    disallow.some((rule) =>
      new RegExp(`^${rule.replace(/[.]/g, "\\$&").replace(/[*]/g, ".*")}`).test(path),
    );

  it("opens every page the sitemap lists", async () => {
    vi.mocked(prismaMock.item.findMany).mockResolvedValue([
      { id: "item_1", updatedAt: new Date() },
    ] as never);
    const paths = (await sitemap()).map(({ url }) => new URL(url).pathname);
    expect(paths).toContain("/items/item_1");
    expect(paths.filter(blocked)).toEqual([]);
  });

  it("keeps crawlers off pages that need a session, and off reset links", () => {
    for (const path of ["/dashboard", "/admin/money", "/items/create", "/items/x/edit", "/rentals/x", "/reset-password/x"]) {
      expect(blocked(path), path).toBe(true);
    }
  });

  it("gives AI agents a summary that names every campus", async () => {
    const text = await llms().text();
    for (const { name } of CAMPUSES) expect(text).toContain(name);
  });
});

describe("analytics addresses", () => {
  it("never carry a reset token, a search or a payment reference", () => {
    expect(analyticsUrl("https://x.et/reset-password/secret?a=1")).toBe(
      "https://x.et/reset-password/[token]",
    );
    expect(analyticsUrl("https://x.et/items?search=kemis&utm_source=tg#a")).toBe(
      "https://x.et/items?utm_source=tg",
    );
  });
});

describe("item page metadata", () => {
  const params = Promise.resolve({ id: "item_1" });

  it("asks search engines not to index a generated item", async () => {
    vi.mocked(prismaMock.item.findUnique).mockResolvedValue({
      name: "Rental Item #2",
      isSynthetic: true,
      pricePerDay: 100,
      listingStatus: "PUBLISHED",
    } as any);
    const meta = await generateMetadata({ params });
    expect(meta.robots).toEqual({ index: false, follow: false });
  });

  it("leaves curated items indexable", async () => {
    vi.mocked(prismaMock.item.findUnique).mockResolvedValue({
      name: "Graphing calculator",
      isSynthetic: false,
      pricePerDay: 100,
      listingStatus: "PUBLISHED",
    } as any);
    const meta = await generateMetadata({ params });
    expect(meta.robots).toBeUndefined();
    expect(meta.title).toBe("Graphing calculator");
  });
});
