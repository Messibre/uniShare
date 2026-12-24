import { describe, expect, it } from "vitest";
import { photoSrcSet } from "@/lib/image-url";

describe("photoSrcSet", () => {
  it("asks Cloudinary for smaller copies of the same photo", () => {
    const set = photoSrcSet("https://res.cloudinary.com/demo/image/upload/v1/gear/camera.jpg")!;
    expect(set.split(", ")[0]).toMatch(
      /^https:\/\/res\.cloudinary\.com\/demo\/image\/upload\/[^/]*w_160\/v1\/gear\/camera\.jpg 160w$/,
    );
  });

  it("leaves photos from anywhere else alone", () => {
    expect(photoSrcSet("https://example.com/camera.jpg")).toBeUndefined();
    expect(photoSrcSet("/gear/camera.webp")).toBeUndefined();
  });
});
