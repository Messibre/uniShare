import { describe, expect, it } from "vitest";
import { itemJsonLd, itemMetadata, type SeoItem } from "@/lib/item-seo";

const item: SeoItem = {
  id: "i1",
  name: "Tent",
  description: "Sleeps four.",
  imageUrl: "https://example.com/tent.jpg",
  pricePerDay: 200,
  campusId: "aastu",
  isDemo: false,
  isSynthetic: false,
  listingStatus: "PUBLISHED",
};

describe("itemMetadata", () => {
  it("says the price and the campus, and shares the item's own photo", () => {
    const meta = itemMetadata(item);
    expect(meta.description).toBe(
      "200 ETB a day, at Addis Ababa Science and Technology University. Sleeps four.",
    );
    expect(meta.openGraph?.images).toEqual([{ url: item.imageUrl, alt: "Tent" }]);
  });

  it("calls a demo item a demo item, wherever the link is shared", () => {
    expect(itemMetadata({ ...item, isDemo: true }).description).toMatch(/^Demo item\./);
  });

  it("cuts a long description at a word", () => {
    const { description } = itemMetadata({ ...item, description: "word ".repeat(80) });
    expect(description!.length).toBeLessThanOrEqual(160);
    expect(description).toMatch(/word…$/);
  });

  it.each([
    ["missing", null],
    ["withdrawn", { ...item, listingStatus: "WITHDRAWN" as const }],
    ["removed", { ...item, listingStatus: "REMOVED" as const }],
    ["generated", { ...item, isSynthetic: true }],
  ])("keeps a %s item out of search", (_, value) => {
    expect(itemMetadata(value).robots).toEqual({ index: false, follow: false });
  });
});

describe("itemJsonLd", () => {
  it("offers a real, published item by the day", () => {
    expect(itemJsonLd(item)?.offers.priceSpecification).toMatchObject({
      price: 200,
      priceCurrency: "ETB",
      unitCode: "DAY",
    });
  });

  it.each([
    ["demo", { isDemo: true }],
    ["generated", { isSynthetic: true }],
    ["paused", { listingStatus: "PAUSED" as const }],
  ])("never offers a %s item to search engines", (_, change) => {
    expect(itemJsonLd({ ...item, ...change })).toBeNull();
  });
});
