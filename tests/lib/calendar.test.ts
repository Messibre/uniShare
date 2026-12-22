import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  canEndOn,
  canStartOn,
  daysBetween,
  isTaken,
  latestEnd,
  monthGrid,
  todayKey,
} from "@/lib/utils/calendar";

const booked = [
  { startDate: "2099-03-10T00:00:00.000Z", endDate: "2099-03-13T00:00:00.000Z" },
];

describe("calendar", () => {
  it("counts days across months and leap years", () => {
    expect(addDays("2096-02-28", 1)).toBe("2096-02-29");
    expect(daysBetween("2099-02-27", "2099-03-02")).toBe(3);
    expect(addMonths("2099-01-31", 1)).toBe("2099-02-01");
    expect(addMonths("2099-01-15", -1)).toBe("2098-12-01");
  });

  it("uses the date in Addis Ababa, not in UTC", () => {
    expect(todayKey(new Date("2099-03-01T21:30:00Z"))).toBe("2099-03-02");
  });

  it("lays a month out in weeks that start on Monday", () => {
    const weeks = monthGrid("2099-03-20"); // 1 March 2099 is a Sunday.
    expect(weeks[0]).toEqual([null, null, null, null, null, null, "2099-03-01"]);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    expect(weeks.flat().filter(Boolean)).toHaveLength(31);
  });

  it("frees the item on the day a booking ends", () => {
    expect(isTaken("2099-03-10", booked)).toBe(true);
    expect(isTaken("2099-03-12", booked)).toBe(true);
    expect(isTaken("2099-03-13", booked)).toBe(false);
  });

  it("lets a rental end on the day the next one starts, but not later", () => {
    expect(latestEnd("2099-03-07", booked)).toBe("2099-03-10");
    expect(canEndOn("2099-03-07", "2099-03-10", booked)).toBe(true);
    expect(canEndOn("2099-03-07", "2099-03-11", booked)).toBe(false);
    expect(canEndOn("2099-03-07", "2099-03-07", booked)).toBe(false);
    expect(latestEnd("2099-03-13", booked)).toBeNull();
  });

  it("only starts on a free day from the first allowed one", () => {
    expect(canStartOn("2099-03-08", "2099-03-09", booked)).toBe(false);
    expect(canStartOn("2099-03-09", "2099-03-09", booked)).toBe(true);
    expect(canStartOn("2099-03-11", "2099-03-09", booked)).toBe(false);
  });
});
