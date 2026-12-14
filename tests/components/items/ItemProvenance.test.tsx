import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  GeneratedItemNotice,
  ItemProvenanceTag,
  itemImageUrl,
  itemTotalLabel,
  GENERATED_ITEM_IMAGE,
} from "@/components/items/ItemProvenance";

describe("ItemProvenanceTag", () => {
  it("tags a generated item", () => {
    render(<ItemProvenanceTag item={{ isSynthetic: true, isDemo: false }} />);
    expect(screen.getByText("Generated")).toBeInTheDocument();
  });

  it("tags a curated demo listing", () => {
    render(<ItemProvenanceTag item={{ isSynthetic: false, isDemo: true }} />);
    expect(screen.getByText("Demo listing")).toBeInTheDocument();
  });

  it("shows nothing on a real listing", () => {
    const { container } = render(
      <ItemProvenanceTag item={{ isSynthetic: false, isDemo: false }} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe("GeneratedItemNotice", () => {
  it("explains a generated item", () => {
    render(<GeneratedItemNotice item={{ isSynthetic: true }} />);
    expect(screen.getByRole("note")).toHaveTextContent(
      "This item was generated to test database speed.",
    );
  });

  it("shows nothing for other items", () => {
    const { container } = render(<GeneratedItemNotice item={{ isSynthetic: false }} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("itemImageUrl()", () => {
  it("uses one local placeholder for generated items, whatever photo they carry", () => {
    expect(
      itemImageUrl({ isSynthetic: true, imageUrl: "https://picsum.photos/400" }),
    ).toBe(GENERATED_ITEM_IMAGE);
  });

  it("keeps the photo of other items", () => {
    const url = "https://res.cloudinary.com/demo/image/upload/a.jpg";
    expect(itemImageUrl({ isSynthetic: false, imageUrl: url })).toBe(url);
    expect(itemImageUrl({ isSynthetic: false })).toBeUndefined();
  });
});

describe("itemTotalLabel()", () => {
  it("says how many results are curated when generated items are mixed in", () => {
    expect(itemTotalLabel({ total: 1000, totalCapped: true, curated: 50 })).toBe(
      "1,000+ items (50 curated)",
    );
  });

  it("gives a plain count when every result is curated", () => {
    expect(itemTotalLabel({ total: 12, totalCapped: false, curated: 12 })).toBe("12 items");
    expect(itemTotalLabel({ total: 1, totalCapped: false, curated: 1 })).toBe("1 item");
  });

  it("gives a plain count when no curated count came back", () => {
    expect(itemTotalLabel({ total: 7, totalCapped: false })).toBe("7 items");
  });
});
