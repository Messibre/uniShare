import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import AuthLayout from "@/app/(auth)/layout";

// docs/CLAIMS.md U1 to U3: there are no reviews, ratings or testimonials.
describe("auth layout brand panel", () => {
  it("shows no rating, testimonial or ID badge", () => {
    const { container } = render(
      <AuthLayout>
        <p>form</p>
      </AuthLayout>,
    );
    const text = container.textContent ?? "";

    expect(text).not.toMatch(/rating/i);
    expect(text).not.toMatch(/\d\.\d/);
    expect(text).not.toMatch(/ID verified/i);
    expect(text).not.toContain("Liya Mekonnen");
    expect(container.querySelector("blockquote, q")).toBeNull();
    expect(screen.getByText("form")).toBeInTheDocument();
  });
});
