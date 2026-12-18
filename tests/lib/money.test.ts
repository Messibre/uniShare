import { describe, it, expect } from "vitest";
import { Prisma } from "@/lib/generated/prisma";
import {
  addMoney,
  formatMoney,
  moneyEquals,
  moneyString,
  multiplyMoney,
  parseMoney,
  percentOf,
  rentalPrice,
  toMoney,
} from "@/lib/money";

describe("parseMoney", () => {
  it("reads numbers and numeric strings with up to two decimals", () => {
    expect(parseMoney(12)).toBe(12);
    expect(parseMoney(12.5)).toBe(12.5);
    expect(parseMoney("12.50")).toBe(12.5);
    expect(parseMoney(" 1250.05 ")).toBe(1250.05);
    expect(parseMoney("0.29")).toBe(0.29);
  });

  it("refuses amounts that are not whole santim", () => {
    expect(parseMoney(12.345)).toBeNull();
    expect(parseMoney("1.005")).toBeNull();
    expect(parseMoney(0.1 + 0.2)).toBeNull();
  });

  it("refuses anything that is not an amount", () => {
    for (const bad of ["", "abc", "12abc", "1e3", "1,250", NaN, Infinity, null, undefined, {}]) {
      expect(parseMoney(bad)).toBeNull();
    }
  });

  it("refuses amounts a numeric(12,2) column cannot hold", () => {
    expect(parseMoney("9999999999.99")).toBe(9999999999.99);
    expect(parseMoney("10000000000")).toBeNull();
  });
});

describe("arithmetic", () => {
  it("adds without floating-point drift", () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(addMoney(0.1, 0.2)).toBe(0.3);
    expect(addMoney(19.99, 0.01, 80)).toBe(100);
    expect(addMoney()).toBe(0);
  });

  it("multiplies by a whole number of days without drift", () => {
    expect(4.35 * 3).not.toBe(13.05);
    expect(multiplyMoney(4.35, 3)).toBe(13.05);
    expect(multiplyMoney(0.1, 3)).toBe(0.3);
  });

  it("refuses a fractional or negative day count", () => {
    expect(() => multiplyMoney(10, 1.5)).toThrow();
    expect(() => multiplyMoney(10, -1)).toThrow();
  });

  it("accepts Prisma Decimal values from numeric columns", () => {
    expect(addMoney(new Prisma.Decimal("0.10"), new Prisma.Decimal("0.20"))).toBe(0.3);
    expect(toMoney(new Prisma.Decimal("1250.50"))).toBe(1250.5);
  });

  it("refuses an amount that has already drifted", () => {
    expect(() => addMoney(0.1 + 0.2, 1)).toThrow();
  });

  it("compares amounts exactly", () => {
    expect(moneyEquals(new Prisma.Decimal("13.05"), multiplyMoney(4.35, 3))).toBe(true);
    expect(moneyEquals(99.99, 100)).toBe(false);
  });
});

describe("percentOf", () => {
  it("takes basis points and rounds half up once", () => {
    // 10% of 12.35 is 1.235: half a santim rounds up.
    expect(percentOf(12.35, 1000)).toBe(1.24);
    // 10% of 12.34 is 1.234: rounds down.
    expect(percentOf(12.34, 1000)).toBe(1.23);
    // 12.5% of 19.99 is 2.49875: rounds to 2.50.
    expect(percentOf(19.99, 1250)).toBe(2.5);
    expect(percentOf(100, 0)).toBe(0);
  });

  it("rounds the exact half up where float maths would round down", () => {
    // 50% of 2.01 is 1.005. As a float that is 1.00499..., which rounds to 1.00.
    expect(Math.round(2.01 * 0.5 * 100) / 100).toBe(1);
    expect(percentOf(2.01, 5000)).toBe(1.01);
  });

  it("rounds once, not per step", () => {
    // 1% of 44.49 is 0.4449. Rounding to 0.445 first would give 0.45.
    expect(percentOf(44.49, 100)).toBe(0.44);
  });

  it("refuses fractional basis points and negative amounts", () => {
    expect(() => percentOf(10, 12.5)).toThrow();
    expect(() => percentOf(-10, 1000)).toThrow();
  });
});

describe("rentalPrice", () => {
  it("is days times the daily price, plus the deposit", () => {
    // As floats, 4.35 * 3 + 0.01 is 13.059999999999999.
    expect(rentalPrice({ pricePerDay: 4.35, deposit: 0.01 }, 3)).toEqual({
      subtotal: 13.05,
      deposit: 0.01,
      total: 13.06,
    });
  });

  it("treats a missing deposit as zero", () => {
    expect(rentalPrice({ pricePerDay: 50, deposit: null }, 2).total).toBe(100);
    expect(rentalPrice({ pricePerDay: 50 }, 2).total).toBe(100);
  });
});

describe("formatting", () => {
  it("adds thousands separators", () => {
    expect(formatMoney(1250)).toBe("1,250 ETB");
    expect(formatMoney(1234567)).toBe("1,234,567 ETB");
    expect(formatMoney(999)).toBe("999 ETB");
  });

  it("shows santim only when there are any", () => {
    expect(formatMoney(12.5)).toBe("12.50 ETB");
    expect(formatMoney(1250.05)).toBe("1,250.05 ETB");
    expect(formatMoney(0)).toBe("0 ETB");
  });

  it("formats negative amounts", () => {
    expect(formatMoney(-1250.5)).toBe("-1,250.50 ETB");
  });

  it("formats Prisma Decimal values", () => {
    expect(formatMoney(new Prisma.Decimal("4500.00"))).toBe("4,500 ETB");
  });

  it("writes a plain two-decimal string for payment providers", () => {
    expect(moneyString(300)).toBe("300.00");
    expect(moneyString(99.99)).toBe("99.99");
    expect(moneyString(new Prisma.Decimal("12.5"))).toBe("12.50");
    expect(moneyString(-0.5)).toBe("-0.50");
  });
});
