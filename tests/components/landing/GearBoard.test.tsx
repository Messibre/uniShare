import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GearBoard } from "@/components/landing/GearBoard";

/** `on` holds the media queries that match. */
function setMedia(...on: string[]) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: on.some((q) => query.includes(q)),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

const step = (name: RegExp) => screen.getByRole("button", { name });

describe("GearBoard", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
  });

  it("shows every step's text without any interaction", () => {
    setMedia("min-width");
    render(<GearBoard />);
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
    expect(screen.getByText(/They have 24 hours to answer/)).toBeInTheDocument();
    expect(step(/Ask for the days/)).toHaveAttribute("aria-current", "step");
  });

  it("jumps to a step when it is pressed", async () => {
    setMedia("min-width");
    render(<GearBoard />);
    await userEvent.click(step(/Pay through Chapa/));
    expect(step(/Pay through Chapa/)).toHaveAttribute("aria-current", "step");
    expect(screen.getAllByText("5,350 ETB").length).toBeGreaterThan(0);
  });

  it("offers no playback to people who ask for less motion", async () => {
    setMedia("min-width", "reduced-motion");
    render(<GearBoard />);
    expect(screen.queryByRole("button", { name: /play|pause/i })).not.toBeInTheDocument();
    await userEvent.click(step(/Get the deposit back/));
    expect(screen.getByText("4,000 ETB")).toBeInTheDocument();
  });
});
