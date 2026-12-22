import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ default: {} }));

import { EXAMPLE } from "@/components/landing/example";
import { percentOf, rentalPrice } from "@/lib/money";
import { COMMISSION_BASIS_POINTS } from "@/lib/settlement/settle";

describe("the landing page's example rental", () => {
  it("charges the commission the app really takes", () => {
    expect(EXAMPLE.commission).toBe(percentOf(EXAMPLE.rent, COMMISSION_BASIS_POINTS));
  });

  it("costs what the app would charge", () => {
    expect(EXAMPLE).toMatchObject(
      (({ subtotal, deposit, total }) => ({ rent: subtotal, deposit, total }))(
        rentalPrice(EXAMPLE, EXAMPLE.days),
      ),
    );
  });
});
