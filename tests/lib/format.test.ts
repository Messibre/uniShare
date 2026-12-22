import { describe, expect, it } from "vitest";
import {
  formatDate,
  formatDateRange,
  formatDateTime,
  formatTimeLeft,
} from "@/lib/utils/format";

describe("dates", () => {
  it("shows a stored rental day as that same day", () => {
    expect(formatDate("2099-03-10T00:00:00.000Z")).toBe("10 Mar 2099");
  });

  it("shows times in Addis Ababa", () => {
    expect(formatDateTime("2099-03-10T21:30:00.000Z")).toBe("11 Mar 2099, 00:30");
  });

  it("repeats the month and year only when they change", () => {
    expect(formatDateRange("2099-03-10", "2099-03-13")).toBe("10 – 13 Mar 2099");
    expect(formatDateRange("2099-03-30", "2099-04-02")).toBe("30 Mar – 2 Apr 2099");
    expect(formatDateRange("2099-12-30", "2100-01-02")).toBe("30 Dec 2099 – 2 Jan 2100");
  });

  it("rounds the time left down, so nobody is promised more than they have", () => {
    const now = new Date("2099-03-10T00:00:00Z");
    expect(formatTimeLeft("2099-03-10T05:59:00Z", now)).toBe("in 5 h");
    expect(formatTimeLeft("2099-03-10T00:40:30Z", now)).toBe("in 40 min");
    expect(formatTimeLeft("2099-03-13T12:00:00Z", now)).toBe("in 3 days");
    expect(formatTimeLeft("2099-03-09T00:00:00Z", now)).toBe("now");
  });
});
