import { describe, it, expect, vi } from "vitest";
import prismaMock from "@/tests/lib/__mocks__/prisma";

vi.mock("@/lib/prisma", () => ({ default: prismaMock }));

import { isListingRequestable } from "@/lib/items";

describe("isListingRequestable", () => {
  it.each([
    ["PUBLISHED", true],
    ["PAUSED", false],
    ["WITHDRAWN", false],
    ["REMOVED", false],
  ] as const)("a %s listing takes new requests: %s", (listingStatus, expected) => {
    expect(isListingRequestable({ listingStatus })).toBe(expected);
  });
});
