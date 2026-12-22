import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import AboutPage from "@/app/(public)/about/page";
import PrivacyPage from "@/app/(public)/privacy/page";
import TermsPage from "@/app/(public)/terms/page";
import { LIMITS } from "@/app/(public)/about/TimeLimits";
import {
  CONDITION_WINDOW_MS,
  HANDOVER_OBJECTION_MS,
  HOLD_MS,
  REQUEST_RESPONSE_MS,
} from "@/lib/rentals/transitions";
import { SUPPORT_EMAIL } from "@/lib/site";

describe.each([
  ["terms", TermsPage],
  ["privacy", PrivacyPage],
])("%s page", (_, Page) => {
  it("links every section, and the support address", () => {
    const { container } = render(<Page />);
    const targets = [...container.querySelectorAll('nav a[href^="#"]')].map((a) =>
      a.getAttribute("href")!.slice(1),
    );
    const sections = [...container.querySelectorAll("section[id]")].map((s) => s.id);
    expect(targets).toEqual(sections);
    expect(new Set(sections).size).toBe(sections.length);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("link", { name: SUPPORT_EMAIL })).toHaveAttribute(
      "href",
      `mailto:${SUPPORT_EMAIL}`,
    );
  });
});

describe("about page", () => {
  it("draws the time limits the code enforces", () => {
    const hour = 60 * 60 * 1000;
    expect(LIMITS.map((l) => l.hours * hour)).toEqual([
      REQUEST_RESPONSE_MS,
      HOLD_MS,
      HANDOVER_OBJECTION_MS,
      CONDITION_WINDOW_MS,
    ]);
    render(<AboutPage />);
    for (const { hours, length } of LIMITS) {
      expect(length).toBe(`${hours} hours`);
      expect(screen.getAllByText(length).length).toBeGreaterThan(0);
    }
  });
});
