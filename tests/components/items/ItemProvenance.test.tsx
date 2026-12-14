import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  GeneratedItemNotice,
  ItemProvenanceTag,
  itemImageUrl,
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
