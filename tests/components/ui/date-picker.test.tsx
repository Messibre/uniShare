import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { DatePicker, type DateRange } from "@/components/ui/date-picker";

const booked = [
  { startDate: "2099-03-10T00:00:00.000Z", endDate: "2099-03-13T00:00:00.000Z" },
];

function Harness() {
  const [range, setRange] = useState<DateRange>({ start: null, end: null });
  return (
    <>
      <DatePicker
        mode="range"
        label="Rental dates"
        min="2099-03-03"
        unavailable={booked}
        value={range}
        onChange={setRange}
      />
      <output>{`${range.start} to ${range.end}`}</output>
    </>
  );
}

const day = (name: RegExp) => screen.getByRole("button", { name });

describe("DatePicker", () => {
  it("picks a start and a return day", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(day(/ 5 March/));
    await user.click(day(/ 8 March/));
    expect(screen.getByRole("status")).toHaveTextContent("2099-03-05 to 2099-03-08");
  });

  it("allows a return on the next booking's first day, and never runs through it", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(day(/ 8 March/));
    await user.click(day(/ 14 March/));
    // Past the booking, so the press starts a new range instead.
    expect(screen.getByRole("status")).toHaveTextContent("2099-03-14 to null");
    await user.click(day(/ 8 March/));
    await user.click(day(/ 10 March/));
    expect(screen.getByRole("status")).toHaveTextContent("2099-03-08 to 2099-03-10");
  });

  it("ignores past and booked days", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(day(/ 2 March/));
    await user.click(day(/ 11 March/));
    expect(screen.getByRole("status")).toHaveTextContent("null to null");
    expect(day(/ 11 March/)).toHaveAccessibleName(/booked/);
  });

  it("works from the keyboard, across months", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    day(/ 3 March/).focus();
    await user.keyboard("{ArrowDown}{ArrowRight}{Enter}");
    expect(screen.getByRole("status")).toHaveTextContent("null to null");
    await user.keyboard("{PageDown}{Enter}");
    expect(screen.getByText("April 2099")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("2099-04-01 to null");
  });
});
