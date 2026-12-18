import { describe, it, expect, vi, beforeEach } from "vitest";
import prismaMock from "./__mocks__/prisma";

vi.mock("@/lib/prisma", () => ({ default: prismaMock }));

import sitemap from "@/app/sitemap";
import { generateMetadata } from "@/app/(dashboard)/items/[id]/layout";

beforeEach(() => vi.mocked(prismaMock.item.findMany).mockResolvedValue([]));

describe("sitemap", () => {
  it("lists only available, published, curated items", async () => {
    await sitemap();
    const where = vi.mocked(prismaMock.item.findMany).mock.calls[0][0]!.where;
    expect(where).toEqual({
      status: "AVAILABLE",
      listingStatus: "PUBLISHED",
      isSynthetic: false,
    });
  });
});

describe("item page metadata", () => {
  const params = Promise.resolve({ id: "item_1" });

  it("asks search engines not to index a generated item", async () => {
    vi.mocked(prismaMock.item.findUnique).mockResolvedValue({
      name: "Rental Item #2",
      isSynthetic: true,
    } as any);
    const meta = await generateMetadata({ params });
    expect(meta.robots).toEqual({ index: false, follow: false });
  });

  it("leaves curated items indexable", async () => {
    vi.mocked(prismaMock.item.findUnique).mockResolvedValue({
      name: "Graphing calculator",
      isSynthetic: false,
    } as any);
    const meta = await generateMetadata({ params });
    expect(meta.robots).toBeUndefined();
    expect(meta.title).toBe("Graphing calculator");
  });
});
