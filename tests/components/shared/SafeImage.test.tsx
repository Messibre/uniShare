import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { SafeImage } from "@/components/shared/SafeImage";

const SRC = "https://res.cloudinary.com/demo/image/upload/v1/camera.jpg";

it("tries the original photo before it gives up", () => {
  render(<SafeImage src={SRC} alt="Camera" sizes="56px" />);
  expect(screen.getByRole("img", { name: "Camera" })).toHaveAttribute("srcset");

  fireEvent.error(screen.getByRole("img", { name: "Camera" }));
  const original = screen.getByRole("img", { name: "Camera" });
  expect(original).toHaveAttribute("src", SRC);
  expect(original).not.toHaveAttribute("srcset");

  fireEvent.error(original);
  expect(screen.getByRole("img", { name: "Camera, no photo" })).toBeInTheDocument();
});
