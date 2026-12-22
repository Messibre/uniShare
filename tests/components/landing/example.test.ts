import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ default: {} }));

import { EXAMPLE, EXAMPLE_COMMISSION } from "@/components/landing/example";
import { rentalPrice } from "@/lib/money";
import { COMMISSION_BASIS_POINTS } from "@/lib/settlement/settle";

describe("the landing page's example rental", () => {
  it("charges the commission the app really takes", () => {
    expect(EXAMPLE_COMMISSION).toBe(COMMISSION_BASIS_POINTS);
  });

  it("costs what the app would charge", () => {
    expect(EXAMPLE).toMatchObject(
      (({ subtotal, deposit, total }) => ({ rent: subtotal, deposit, total }))(
        rentalPrice(EXAMPLE, EXAMPLE.days),
      ),
    );
  });
});
