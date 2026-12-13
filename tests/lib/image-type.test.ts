import { describe, it, expect } from "vitest";
import { detectImageType } from "@/lib/utils/image-type";

const bytes = (...values: number[]) => Buffer.from(values);
const ascii = (text: string) => Buffer.from(text, "ascii");

describe("detectImageType()", () => {
  it("recognises JPEG, PNG and WebP by their first bytes", () => {
    expect(detectImageType(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0))).toBe("image/jpeg");
    expect(
      detectImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0)),
    ).toBe("image/png");
    expect(
      detectImageType(Buffer.concat([ascii("RIFF"), bytes(1, 2, 3, 4), ascii("WEBPVP8 ")])),
    ).toBe("image/webp");
  });

  it.each([
    ["an HTML page renamed to .jpg", ascii("<html><script>alert(1)</script>")],
    ["an SVG", ascii('<svg xmlns="http://www.w3.org/2000/svg"></svg>')],
    ["a RIFF file that is not WebP", Buffer.concat([ascii("RIFF"), bytes(0, 0, 0, 0), ascii("WAVE")])],
    ["an empty file", Buffer.alloc(0)],
    ["a truncated PNG header", bytes(0x89, 0x50, 0x4e)],
  ])("rejects %s", (_label, buffer) => {
    expect(detectImageType(buffer)).toBeNull();
  });
});
