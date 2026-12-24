import { describe, expect, it } from "vitest";
import { poolMax } from "@/lib/prisma";

describe("poolMax", () => {
  it("opens one connection unless told otherwise", () => {
    for (const value of [undefined, "", "0", "-2", "1.5", "many"]) expect(poolMax(value)).toBe(1);
    expect(poolMax("5")).toBe(5);
  });
});
