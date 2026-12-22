import { describe, expect, it } from "vitest";
import { BARS, clip, position, trackOf } from "@/components/rentals/days";
import { STAGES } from "@/components/rentals/turn";

const rental = { startDate: "2026-12-10T00:00:00.000Z", endDate: "2026-12-13T00:00:00.000Z" };
const at = (iso: string) => Date.parse(iso);

describe("a rental as days on a line", () => {
  it("draws the charged days and leaves the return day out", () => {
    const track = trackOf(rental, "BOOKED", at("2026-12-09T09:00:00Z"));
    expect(track).toMatchObject({ first: "2026-12-09", length: 7, start: 1, end: 4, late: 0 });
    expect(track.today).toBeCloseTo(0.5);
  });

  it("puts today on Addis Ababa's day, not UTC's", () => {
    // 22:00 UTC on the 9th is 01:00 on the 10th in Addis Ababa.
    expect(position("2026-12-10", at("2026-12-09T22:00:00Z"))).toBeCloseTo(1 / 24);
  });

  it("stretches to today, and counts the late days", () => {
    const track = trackOf(rental, "OVERDUE", at("2026-12-16T09:00:00Z"));
    expect(track.late).toBe(3);
    expect(track.today).toBeLessThan(track.length);
  });

  it("leaves today out when it is more than a month away", () => {
    expect(trackOf(rental, "COMPLETED", at("2027-03-01T09:00:00Z"))).toMatchObject({
      today: null,
      length: 7,
    });
  });

  it("cuts a bar at the edges of the dashboard's two weeks", () => {
    expect(clip("2026-12-12", 14, rental.startDate, rental.endDate)).toEqual({
      from: 0,
      to: 1,
      cutLeft: true,
      cutRight: false,
    });
    expect(clip("2026-12-13", 14, rental.startDate, rental.endDate)).toBeNull();
    expect(clip("2026-11-20", 14, rental.startDate, rental.endDate)).toBeNull();
  });

  it("has a bar for every stage", () => {
    expect(Object.keys(BARS).sort()).toEqual([...STAGES].sort());
  });
});
