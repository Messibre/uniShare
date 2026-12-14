import { describe, it, expect, vi } from "vitest";
import prismaMock from "./__mocks__/prisma";

vi.mock("@/lib/prisma", () => ({ default: prismaMock }));

import { UNPAID_RENTAL_TTL_MS } from "@/lib/rental-expiry";
import { UNPAID_TTL_MS } from "@/components/rentals/payment-view";

describe("payment panel deadline", () => {
  it("counts down to the same moment the expiry job cancels the request", () => {
    expect(UNPAID_TTL_MS).toBe(UNPAID_RENTAL_TTL_MS);
  });
});
