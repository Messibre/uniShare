import { describe, it, expect } from "vitest";
import { Prisma } from "@/lib/generated/prisma";
import "@/lib/prisma";

// Money columns are numeric(12,2), read as Prisma Decimal. API responses and
// the UI read them as plain ETB numbers, as they did when the columns were
// floats.
describe("money in JSON responses", () => {
  it("serializes a Decimal as a number, not a string", () => {
    const rental = {
      totalPrice: new Prisma.Decimal("2550.50"),
      item: { pricePerDay: new Prisma.Decimal("1250.25"), deposit: null },
      payments: [{ amount: new Prisma.Decimal("2550.50") }],
    };

    expect(JSON.parse(JSON.stringify(rental))).toEqual({
      totalPrice: 2550.5,
      item: { pricePerDay: 1250.25, deposit: null },
      payments: [{ amount: 2550.5 }],
    });
  });

  it("keeps the response shape through Response.json", async () => {
    const res = Response.json({ amount: new Prisma.Decimal("300.00") });
    expect(await res.json()).toEqual({ amount: 300 });
  });
});
