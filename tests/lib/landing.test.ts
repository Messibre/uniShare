import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ cacheLife: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ default: {} }));
vi.mock("@/lib/items", () => ({ getItems: vi.fn() }));

import { cacheLife } from "next/cache";
import { getItems } from "@/lib/items";
import { getLandingItems } from "@/lib/landing";

const row = (id: string, extra = {}) => ({
  id,
  name: id,
  imageUrl: "https://res.cloudinary.com/x.jpg",
  isSynthetic: false,
  isFeatured: false,
  isDemo: false,
  ...extra,
});

describe("landing listings", () => {
  beforeEach(() => {
    vi.mocked(getItems).mockReset();
  });

  it("never shows a generated item or one without a photo, and puts featured first", async () => {
    vi.mocked(getItems).mockResolvedValue({
      items: [
        row("plain", { isDemo: true }),
        row("generated", { isSynthetic: true }),
        row("no-photo", { imageUrl: null }),
        row("featured", { isFeatured: true }),
      ],
    } as never);
    const items = await getLandingItems();
    expect(items?.map((item) => item.id)).toEqual(["featured", "plain"]);
    // The page needs this to print the "Demo listing" tag.
    expect(items?.[1].isDemo).toBe(true);
  });

  it("does not take the page down with the database", async () => {
    vi.mocked(getItems).mockRejectedValue(new Error("db down"));
    await expect(getLandingItems()).resolves.toBeNull();
    // Anything longer would save the failure with the page.
    expect(cacheLife).toHaveBeenLastCalledWith("seconds");
  });
});
